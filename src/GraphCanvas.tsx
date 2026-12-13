import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { MemoryGraph } from './types'

const colors: Record<string, THREE.ColorRepresentation> = {
  conceito: '#9be3be',
  memória: '#e7c68c',
  raciocínio: '#b5a4ff',
  ferramenta: '#77b9de',
  interação: '#e89587',
}

interface GraphCanvasProps {
  graph: MemoryGraph
  selectedId: string | null
  onSelect: (id: string) => void
}

export default function GraphCanvas({ graph, selectedId, onSelect }: GraphCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const selectRef = useRef(onSelect)
  const selectedRef = useRef(selectedId)
  selectRef.current = onSelect
  selectedRef.current = selectedId

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch (error) {
      console.error('WebGL não está disponível para a Sala de Pensamento:', error)
      host.dataset.unavailable = 'true'
      return
    }

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
    camera.position.set(0, 0, 12)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x000000, 0)
    host.appendChild(renderer.domElement)

    const group = new THREE.Group()
    scene.add(group)
    scene.add(new THREE.AmbientLight(0xb9c9c4, 2.2))
    const pointLight = new THREE.PointLight(0x9be3be, 38, 22)
    pointLight.position.set(2, 4, 6)
    scene.add(pointLight)

    const positions = new Map<string, THREE.Vector3>()
    const count = Math.max(graph.nodes.length, 1)
    graph.nodes.forEach((node, index) => {
      const angle = index * Math.PI * (3 - Math.sqrt(5))
      const radius = 3.2 * Math.sqrt((index + 0.5) / count)
      positions.set(
        node.id,
        new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.68, Math.sin(angle * 0.7) * 0.8),
      )
    })

    const lineMaterial = new THREE.LineBasicMaterial({ color: '#587365', transparent: true, opacity: 0.38 })
    for (const edge of graph.edges) {
      const source = positions.get(edge.source)
      const target = positions.get(edge.target)
      if (!source || !target) continue
      const geometry = new THREE.BufferGeometry().setFromPoints([source, target])
      const line = new THREE.Line(geometry, lineMaterial)
      line.userData.edgeId = edge.id
      group.add(line)
    }

    const sphereGeometry = new THREE.SphereGeometry(0.11, 24, 24)
    graph.nodes.forEach((node) => {
      const material = new THREE.MeshStandardMaterial({
        color: colors[node.kind] ?? '#9be3be',
        emissive: colors[node.kind] ?? '#9be3be',
        emissiveIntensity: 0.7,
        roughness: 0.35,
        metalness: 0.15,
      })
      const sphere = new THREE.Mesh(sphereGeometry, material)
      sphere.position.copy(positions.get(node.id)!)
      sphere.scale.setScalar(0.8 + node.weight * 0.65)
      sphere.userData.nodeId = node.id
      group.add(sphere)

      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          color: colors[node.kind] ?? '#9be3be',
          transparent: true,
          opacity: 0.16 + node.weight * 0.12,
          depthWrite: false,
        }),
      )
      glow.position.copy(sphere.position)
      glow.scale.set(0.75 + node.weight * 0.6, 0.75 + node.weight * 0.6, 1)
      glow.userData.nodeId = node.id
      group.add(glow)
    })

    const resize = () => {
      const width = host.clientWidth
      const height = host.clientHeight
      if (!width || !height) return
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(host)

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    const onPointerDown = (event: PointerEvent) => {
      const bounds = renderer.domElement.getBoundingClientRect()
      pointer.set(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
      )
      raycaster.setFromCamera(pointer, camera)
      const target = raycaster.intersectObjects(group.children).find((hit) => hit.object.userData.nodeId)
      if (target?.object.userData.nodeId) selectRef.current(target.object.userData.nodeId as string)
    }
    renderer.domElement.addEventListener('pointerdown', onPointerDown)

    let dragging = false
    let previousX = 0
    let previousY = 0
    const onDragStart = (event: PointerEvent) => {
      dragging = true
      previousX = event.clientX
      previousY = event.clientY
      renderer.domElement.setPointerCapture(event.pointerId)
    }
    const onDrag = (event: PointerEvent) => {
      if (!dragging) return
      group.rotation.y += (event.clientX - previousX) * 0.004
      group.rotation.x += (event.clientY - previousY) * 0.004
      previousX = event.clientX
      previousY = event.clientY
    }
    const onDragEnd = () => {
      dragging = false
    }
    renderer.domElement.addEventListener('pointerdown', onDragStart)
    renderer.domElement.addEventListener('pointermove', onDrag)
    renderer.domElement.addEventListener('pointerup', onDragEnd)
    renderer.domElement.addEventListener('pointercancel', onDragEnd)
    const onWheel = (event: WheelEvent) => {
      camera.position.z = THREE.MathUtils.clamp(camera.position.z + event.deltaY * 0.006, 6, 20)
    }
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true })

    const clock = new THREE.Clock()
    let frame = 0
    const animate = () => {
      frame = requestAnimationFrame(animate)
      const elapsed = clock.getElapsedTime()
      group.children.forEach((object) => {
        const id = object.userData.nodeId as string | undefined
        if (!id) return
        const isSelected = selectedRef.current === id
        if (object instanceof THREE.Mesh) {
          const scale = 0.8 + (graph.nodes.find((node) => node.id === id)?.weight ?? 0.5) * 0.65
          object.scale.setScalar(scale * (isSelected ? 1.28 : 1 + Math.sin(elapsed * 1.5 + object.position.x) * 0.04))
        }
      })
      renderer.render(scene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointerdown', onDragStart)
      renderer.domElement.removeEventListener('pointermove', onDrag)
      renderer.domElement.removeEventListener('pointerup', onDragEnd)
      renderer.domElement.removeEventListener('pointercancel', onDragEnd)
      renderer.domElement.removeEventListener('wheel', onWheel)
      group.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite) {
          object.geometry?.dispose()
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose())
          else object.material.dispose()
        }
      })
      scene.clear()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [graph])

  return <div className="graph-canvas" ref={hostRef} aria-label="Grafo 3D interativo de memória" />
}
