import { useEffect, useRef, useState } from 'react'
import { FaceDetection } from '@mediapipe/face_detection'
import type { Results } from '@mediapipe/face_detection'
import { Camera, CameraOff, LoaderCircle, ShieldCheck } from 'lucide-react'

interface FaceBox {
  id: number
  left: number
  top: number
  width: number
  height: number
}

function describeCameraError(cause: unknown): string {
  if (cause instanceof DOMException) {
    if (cause.name === 'NotAllowedError' || cause.name === 'SecurityError') {
      return 'Acesso à câmera negado. Permita a câmera nas configurações do navegador e tente novamente.'
    }
    if (cause.name === 'NotFoundError' || cause.name === 'OverconstrainedError') {
      return 'Não encontrei uma câmera compatível neste aparelho.'
    }
  }
  return cause instanceof Error ? cause.message : 'Não foi possível iniciar a câmera.'
}

export default function FaceReader() {
  const [isStarting, setIsStarting] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [status, setStatus] = useState('Câmera desligada')
  const [error, setError] = useState('')
  const [faces, setFaces] = useState<FaceBox[]>([])
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const detectorRef = useRef<FaceDetection | null>(null)
  const animationRef = useRef<number | null>(null)
  const processingRef = useRef(false)

  const stopCamera = () => {
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current)
    animationRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setIsRunning(false)
    setFaces([])
    setStatus('Câmera desligada')
  }

  const startCamera = async () => {
    setError('')
    setIsStarting(true)
    try {
      if (!window.isSecureContext) {
        throw new Error('A câmera exige HTTPS ou localhost.')
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Este navegador não oferece acesso à câmera.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } },
      })
      streamRef.current = stream
      const video = videoRef.current
      if (!video) throw new Error('A visualização da câmera não está pronta.')
      video.srcObject = stream
      await video.play()
      setIsRunning(true)
      setStatus('Preparando o detector offline…')
    } catch (cause) {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      setError(describeCameraError(cause))
      setStatus('Câmera desligada')
    } finally {
      setIsStarting(false)
    }
  }

  useEffect(() => {
    if (!isRunning) return
    let cancelled = false
    let lastDetectionAt = 0
    const detector = new FaceDetection({
      locateFile: (filename) => new URL(`face-detection/${filename}`, document.baseURI).href,
    })
    detectorRef.current = detector
    detector.setOptions({ model: 'short', minDetectionConfidence: 0.6 })
    detector.onResults((result: Results) => {
      setFaces(result.detections.map(({ boundingBox }, id) => ({
        id,
        left: (boundingBox.xCenter - boundingBox.width / 2) * 100,
        top: (boundingBox.yCenter - boundingBox.height / 2) * 100,
        width: boundingBox.width * 100,
        height: boundingBox.height * 100,
      })))
    })

    const scheduleDetection = () => {
      if (cancelled) return
      animationRef.current = requestAnimationFrame(() => {
        const now = performance.now()
        const video = videoRef.current
        if (
          video
          && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
          && now - lastDetectionAt >= 180
          && !processingRef.current
        ) {
          lastDetectionAt = now
          processingRef.current = true
          detector.send({ image: video }).catch((cause: unknown) => {
            if (!cancelled) {
              setError(describeCameraError(cause))
              setStatus('A leitura foi interrompida')
              stopCamera()
            }
          }).finally(() => {
            processingRef.current = false
          })
        }
        scheduleDetection()
      })
    }

    detector.initialize().then(() => {
      if (cancelled) {
        void detector.close()
        return
      }
      setStatus('Leitura local ativa')
      scheduleDetection()
    }).catch((cause: unknown) => {
      if (cancelled) return
      setError(`Não foi possível carregar o detector facial offline. ${describeCameraError(cause)}`)
      setStatus('Detector indisponível')
      stopCamera()
    })

    return () => {
      cancelled = true
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current)
      animationRef.current = null
      if (detectorRef.current === detector) detectorRef.current = null
      void detector.close()
    }
  }, [isRunning])

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  return (
    <section className="face-reader-card">
      <div className="face-reader-toolbar">
        <div className="face-reader-status" role="status" aria-live="polite">
          <span className={`face-reader-dot ${isRunning ? 'active' : ''}`} />
          {status}
        </div>
        <div className="face-reader-actions">
          {isRunning ? (
            <button type="button" className="router-help" onClick={stopCamera}><CameraOff size={15} /> Parar câmera</button>
          ) : (
            <button type="button" className="discover-button" onClick={() => void startCamera()} disabled={isStarting}>
              {isStarting ? <><LoaderCircle size={15} className="spin" /> Iniciando…</> : <><Camera size={15} /> Iniciar leitura</>}
            </button>
          )}
        </div>
      </div>
      {error && <p className="face-reader-error" role="alert">{error}</p>}
      <div className="face-reader-stage">
        <video ref={videoRef} className="face-reader-video" autoPlay muted playsInline aria-label="Visualização local da câmera" />
        {faces.map((face) => (
          <span
            className="face-reader-box"
            key={face.id}
            style={{ left: `${face.left}%`, top: `${face.top}%`, width: `${face.width}%`, height: `${face.height}%` }}
            aria-label={`Rosto detectado ${face.id + 1}`}
          />
        ))}
        {!isRunning && <div className="face-reader-placeholder"><Camera size={24} /><span>A câmera permanece desligada até você iniciar a leitura.</span></div>}
      </div>
      <div className="face-reader-result">
        <strong>{faces.length} {faces.length === 1 ? 'rosto detectado' : 'rostos detectados'}</strong>
        <span>Detecção de presença e posição; não identifica pessoas.</span>
      </div>
      <div className="face-reader-local-note"><ShieldCheck size={14} /><span>Áudio desativado · sem captura ou armazenamento de imagens · sem envio pela rede</span></div>
    </section>
  )
}
