import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { MemoryGraph, MemoryNode } from './types'

const palette: Record<string, string> = {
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

interface NodeVisual {
  node: MemoryNode
  group: THREE.Group
  core: THREE.Mesh
  halo: THREE.Mesh
  glow: THREE.Sprite
  label: THREE.Sprite
  basePos: THREE.Vector3
  phase: number
}

interface EdgeVisual {
  sourceId: string
  targetId: string
  line: THREE.Line
  material: THREE.LineBasicMaterial
  pulse: THREE.Mesh
  curve: [THREE.Vector3, THREE.Vector3]
  speed: number
  offset: number
}

function createLabelSprite(text: string, accent: string, isRoot = false): THREE.Sprite {
  const canvas = document.createElement('canvas')
  const dpr = 2
  const width = 360
  const height = 76
  canvas.width = width * dpr
  canvas.height = height * dpr

  const context = canvas.getContext('2d')!
  context.scale(dpr, dpr)

  const trimmed = text.length > 26 ? `${text.slice(0, 25)}…` : text
  context.font = isRoot ? '700 20px Manrope, sans-serif' : '500 17px "DM Sans", sans-serif'
  const textWidth = context.measureText(trimmed).width
  const pillWidth = Math.min(width - 16, textWidth + 32)
  const pillHeight = isRoot ? 38 : 32
  const x = (width - pillWidth) / 2
  const y = (height - pillHeight) / 2

  context.fillStyle = isRoot ? 'rgba(17, 29, 23, 0.88)' : 'rgba(11, 15, 19, 0.78)'
  context.beginPath()
  context.roundRect(x, y, pillWidth, pillHeight, pillHeight / 2)
  context.fill()

  context.strokeStyle = isRoot ? accent : 'rgba(224, 240, 230, 0.16)'
  context.lineWidth = isRoot ? 1.5 : 1
  context.stroke()

  context.fillStyle = isRoot ? '#eef7f1' : '#d5dfd8'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(trimmed, width / 2, height / 2 + 0.5)

  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter

  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  }))
  sprite.scale.set(isRoot ? 2.5 : 2.1, isRoot ? 0.52 : 0.44, 1)
  return sprite
}

function createGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
  gradient.addColorStop(0.3, 'rgba(255, 255, 255, 0.35)')
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

function computeSphericalPositions(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const positions = new Map<string, THREE.Vector3>()
  if (nodes.some((node) => node.id === 'nomade')) {
    positions.set('nomade', new THREE.Vector3())
  }

  const orbiting = nodes.filter((node) => node.id !== 'nomade')
  const total = Math.max(orbiting.length, 1)
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))

  orbiting.forEach((node, index) => {
    const t = (index + 0.5) / total
    const y = 1 - 2 * t
    const radialSlice = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = index * goldenAngle
    const shellRadius = 2.3 + (1 - node.weight) * 1.95 + (index % 3) * 0.25
    positions.set(node.id, new THREE.Vector3(
      Math.cos(theta) * radialSlice * shellRadius,
      y * shellRadius * 0.85,
      Math.sin(theta) * radialSlice * shellRadius,
    ))
  })

  return positions
}

function disposeGraph(group: THREE.Group, sharedGlowTexture: THREE.Texture): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()

  for (const object of group.children) {
    if ('geometry' in object && object.geometry instanceof THREE.BufferGeometry) {
      geometries.add(object.geometry)
    }
    if ('material' in object) {
      const objectMaterials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of objectMaterials) {
        if (!(material instanceof THREE.Material)) continue
        materials.add(material)
        const map = (material as THREE.SpriteMaterial).map
        if (map && map !== sharedGlowTexture) textures.add(map)
      }
    }
  }

  group.clear()
  geometries.forEach((geometry) => geometry.dispose())
  materials.forEach((material) => material.dispose())
  textures.forEach((texture) => texture.dispose())
}

export default function GraphCanvas({ graph, selectedId, onSelect }: GraphCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const selectRef = useRef(onSelect)
  const selectedRef = useRef(selectedId)
  const hoveredRef = useRef<string | null>(null)
  const worldGroupRef = useRef<THREE.Group | null>(null)
  const graphGroupRef = useRef<THREE.Group | null>(null)
  const nodeVisualsRef = useRef<Record<string, NodeVisual>>({})
  const edgeVisualsRef = useRef<EdgeVisual[]>([])
  const glowTextureRef = useRef<THREE.CanvasTexture | null>(null)
  const autoRotateRef = useRef(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  selectRef.current = onSelect
  selectedRef.current = selectedId

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch (error) {
      console.error('WebGL não está disponível para a Sala de Pensamento:', error)
      host.dataset.unavailable = 'true'
      return
    }

    const scene = new THREE.Scene()
    scene.fog = new THREE.FogExp2(0x0b0f13, 0.042)

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
    camera.position.set(0, 0.6, 13)

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setClearColor(0x000000, 0)
    host.appendChild(renderer.domElement)

    const glowTexture = createGlowTexture()
    glowTextureRef.current = glowTexture

    scene.add(new THREE.AmbientLight(0x9fb8ad, 1.4))
    const keyLight = new THREE.PointLight(0x9be3be, 55, 28)
    keyLight.position.set(4, 5, 7)
    scene.add(keyLight)

    const rimLight = new THREE.PointLight(0x77b9de, 36, 26)
    rimLight.position.set(-5, -4, -6)
    scene.add(rimLight)

    const worldGroup = new THREE.Group()
    const graphGroup = new THREE.Group()
    scene.add(worldGroup)
    worldGroup.add(graphGroup)
    worldGroupRef.current = worldGroup
    graphGroupRef.current = graphGroup

    const ringGeometry1 = new THREE.RingGeometry(2.75, 2.775, 96)
    const ringGeometry2 = new THREE.RingGeometry(3.85, 3.87, 112)
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0x9be3be,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const ring1 = new THREE.Mesh(ringGeometry1, ringMaterial)
    ring1.rotation.set(Math.PI * 0.38, Math.PI * 0.12, 0)
    const ring2 = new THREE.Mesh(ringGeometry2, ringMaterial)
    ring2.rotation.set(-Math.PI * 0.28, Math.PI * 0.22, 0)
    worldGroup.add(ring1, ring2)

    const starCount = 160
    const starPositions = new Float32Array(starCount * 3)
    for (let index = 0; index < starCount; index += 1) {
      const radius = 4.5 + Math.random() * 6.5
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      starPositions[index * 3] = radius * Math.sin(phi) * Math.cos(theta)
      starPositions[index * 3 + 1] = radius * Math.cos(phi)
      starPositions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta)
    }
    const starsGeometry = new THREE.BufferGeometry()
    starsGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
    const starsMaterial = new THREE.PointsMaterial({
      color: 0x9be3be,
      size: 0.045,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    })
    const starField = new THREE.Points(starsGeometry, starsMaterial)
    worldGroup.add(starField)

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
    let dragging = false
    let activePointer: number | null = null
    let downX = 0
    let downY = 0
    let previousX = 0
    let previousY = 0
    let velocityX = 0
    let velocityY = 0

    const updatePointer = (event: PointerEvent) => {
      const bounds = renderer.domElement.getBoundingClientRect()
      if (!bounds.width || !bounds.height) return
      pointer.set(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
      )
    }

    const pickNode = (): string | null => {
      raycaster.setFromCamera(pointer, camera)
      const targets: THREE.Object3D[] = []
      Object.values(nodeVisualsRef.current).forEach((visual) => targets.push(visual.core, visual.halo))
      const hit = raycaster.intersectObjects(targets, false)[0]
      return (hit?.object.userData.nodeId as string | undefined) ?? null
    }

    const onPointerDown = (event: PointerEvent) => {
      if (activePointer !== null) return
      activePointer = event.pointerId
      dragging = true
      downX = previousX = event.clientX
      downY = previousY = event.clientY
      velocityX = 0
      velocityY = 0
      renderer.domElement.setPointerCapture(event.pointerId)
    }

    const onPointerMove = (event: PointerEvent) => {
      if (activePointer === event.pointerId && dragging) {
        const deltaX = event.clientX - previousX
        const deltaY = event.clientY - previousY
        velocityY = deltaX * 0.0055
        velocityX = deltaY * 0.0055
        worldGroup.rotation.y += velocityY
        worldGroup.rotation.x = THREE.MathUtils.clamp(worldGroup.rotation.x + velocityX, -1.25, 1.25)
        previousX = event.clientX
        previousY = event.clientY
        return
      }

      updatePointer(event)
      hoveredRef.current = pickNode()
      renderer.domElement.style.cursor = hoveredRef.current ? 'pointer' : 'grab'
    }

    const onPointerUp = (event: PointerEvent) => {
      if (activePointer !== event.pointerId) return
      dragging = false
      const moved = Math.hypot(event.clientX - downX, event.clientY - downY)
      if (moved < 6) {
        updatePointer(event)
        const hitId = pickNode()
        if (hitId) selectRef.current(hitId)
      }
      if (renderer.domElement.hasPointerCapture(event.pointerId)) {
        renderer.domElement.releasePointerCapture(event.pointerId)
      }
      activePointer = null
    }

    const onPointerCancel = (event: PointerEvent) => {
      if (activePointer !== event.pointerId) return
      dragging = false
      activePointer = null
      velocityX = 0
      velocityY = 0
    }

    const onPointerLeave = () => {
      if (activePointer === null) {
        hoveredRef.current = null
        renderer.domElement.style.cursor = 'grab'
      }
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      camera.position.z = THREE.MathUtils.clamp(camera.position.z + event.deltaY * 0.006, 6, 20)
    }

    const onDoubleClick = () => {
      autoRotateRef.current = !autoRotateRef.current
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const rotationStep = 0.12
      if (event.key === 'ArrowLeft') worldGroup.rotation.y -= rotationStep
      else if (event.key === 'ArrowRight') worldGroup.rotation.y += rotationStep
      else if (event.key === 'ArrowUp') worldGroup.rotation.x = THREE.MathUtils.clamp(worldGroup.rotation.x - rotationStep, -1.25, 1.25)
      else if (event.key === 'ArrowDown') worldGroup.rotation.x = THREE.MathUtils.clamp(worldGroup.rotation.x + rotationStep, -1.25, 1.25)
      else if (event.key === '+' || event.key === '=') camera.position.z = Math.max(6, camera.position.z - 1)
      else if (event.key === '-') camera.position.z = Math.min(20, camera.position.z + 1)
      else if (event.key === ' ') autoRotateRef.current = !autoRotateRef.current
      else return
      event.preventDefault()
    }

    const dom = renderer.domElement
    dom.tabIndex = 0
    dom.setAttribute('aria-label', 'Grafo 3D. Use as setas para girar, mais e menos para aproximar e espaço para pausar o giro.')
    dom.addEventListener('pointerdown', onPointerDown)
    dom.addEventListener('pointermove', onPointerMove)
    dom.addEventListener('pointerup', onPointerUp)
    dom.addEventListener('pointercancel', onPointerCancel)
    dom.addEventListener('pointerleave', onPointerLeave)
    dom.addEventListener('wheel', onWheel, { passive: false })
    dom.addEventListener('dblclick', onDoubleClick)
    dom.addEventListener('keydown', onKeyDown)

    const clock = new THREE.Clock()
    let frame = 0
    const animate = () => {
      frame = requestAnimationFrame(animate)
      const elapsed = clock.getElapsedTime()

      if (!dragging) {
        if (Math.abs(velocityX) > 0.0001 || Math.abs(velocityY) > 0.0001) {
          worldGroup.rotation.y += velocityY
          worldGroup.rotation.x = THREE.MathUtils.clamp(worldGroup.rotation.x + velocityX, -1.25, 1.25)
          velocityX *= 0.92
          velocityY *= 0.92
        } else if (autoRotateRef.current) {
          worldGroup.rotation.y += 0.0018
        }
      }

      ring1.rotation.z = elapsed * 0.06
      ring2.rotation.z = -elapsed * 0.045
      starField.rotation.y = -elapsed * 0.015

      const activeId = selectedRef.current ?? hoveredRef.current

      Object.entries(nodeVisualsRef.current).forEach(([id, visual]) => {
        const isRoot = id === 'nomade'
        const isFocused = activeId === id
        const isConnected = activeId !== null && edgeVisualsRef.current.some(
          (edge) =>
            (edge.sourceId === activeId && edge.targetId === id) ||
            (edge.targetId === activeId && edge.sourceId === id),
        )
        const floatOffset = isRoot ? 0 : Math.sin(elapsed * 1.3 + visual.phase) * 0.07
        visual.group.position.set(visual.basePos.x, visual.basePos.y + floatOffset, visual.basePos.z)

        const baseScale = isRoot ? 1.55 : 0.78 + visual.node.weight * 0.72
        const targetScale = baseScale * (isFocused ? 1.34 : isConnected ? 1.12 : 1)
        const easedScale = visual.core.scale.x + (targetScale - visual.core.scale.x) * 0.14
        visual.core.scale.setScalar(easedScale)

        visual.halo.rotation.z = elapsed * (isFocused ? 1.4 : 0.45) + visual.phase
        visual.halo.rotation.x = Math.sin(elapsed * 0.7 + visual.phase) * 0.5
        visual.halo.visible = isFocused || isConnected || isRoot

        const coreMaterial = visual.core.material as THREE.MeshPhysicalMaterial
        coreMaterial.emissiveIntensity = isFocused ? 1.35 : isConnected ? 0.95 : 0.75
        const glowMaterial = visual.glow.material as THREE.SpriteMaterial
        glowMaterial.opacity = isFocused ? 0.72 : isConnected ? 0.52 : 0.32
        const labelMaterial = visual.label.material as THREE.SpriteMaterial
        labelMaterial.opacity = isFocused || isRoot ? 1 : isConnected ? 0.92 : 0.78
      })

      edgeVisualsRef.current.forEach((edge) => {
        const isHighlighted = activeId !== null && (edge.sourceId === activeId || edge.targetId === activeId)
        edge.material.opacity = isHighlighted ? 0.85 : activeId !== null ? 0.1 : 0.34
        edge.material.color.set(isHighlighted ? '#9be3be' : '#587365')
        edge.pulse.visible = isHighlighted || activeId === null
        if (edge.pulse.visible) {
          const progress = (elapsed * edge.speed + edge.offset) % 1
          edge.pulse.position.lerpVectors(edge.curve[0], edge.curve[1], progress)
          edge.pulse.scale.setScalar(isHighlighted ? 1.35 : 0.7)
        }
      })

      renderer.render(scene, camera)
    }
    animate()

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      dom.removeEventListener('pointerdown', onPointerDown)
      dom.removeEventListener('pointermove', onPointerMove)
      dom.removeEventListener('pointerup', onPointerUp)
      dom.removeEventListener('pointercancel', onPointerCancel)
      dom.removeEventListener('pointerleave', onPointerLeave)
      dom.removeEventListener('wheel', onWheel)
      dom.removeEventListener('dblclick', onDoubleClick)
      dom.removeEventListener('keydown', onKeyDown)

      disposeGraph(graphGroup, glowTexture)
      ringGeometry1.dispose()
      ringGeometry2.dispose()
      ringMaterial.dispose()
      starsGeometry.dispose()
      starsMaterial.dispose()
      glowTexture.dispose()
      worldGroup.clear()
      scene.clear()
      worldGroupRef.current = null
      graphGroupRef.current = null
      glowTextureRef.current = null
      renderer.dispose()
      dom.remove()
    }
  }, [])

  useEffect(() => {
    const group = graphGroupRef.current
    const glowTexture = glowTextureRef.current
    if (!group || !glowTexture) return

    disposeGraph(group, glowTexture)
    nodeVisualsRef.current = {}
    edgeVisualsRef.current = []

    const positions = computeSphericalPositions(graph.nodes)

    graph.edges.forEach((edge, index) => {
      const source = positions.get(edge.source)
      const target = positions.get(edge.target)
      if (!source || !target) return

      const material = new THREE.LineBasicMaterial({
        color: '#587365',
        transparent: true,
        opacity: 0.34,
      })
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([source, target]),
        material,
      )
      group.add(line)

      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(0.042, 12, 12),
        new THREE.MeshBasicMaterial({
          color: '#b7f5d4',
          transparent: true,
          opacity: 0.85,
        }),
      )
      pulse.position.copy(source)
      group.add(pulse)

      edgeVisualsRef.current.push({
        sourceId: edge.source,
        targetId: edge.target,
        line,
        material,
        pulse,
        curve: [source.clone(), target.clone()],
        speed: 0.25 + (edge.weight ?? 0.5) * 0.35,
        offset: (index * 0.37) % 1,
      })
    })

    graph.nodes.forEach((node, index) => {
      const position = positions.get(node.id) ?? new THREE.Vector3()
      const color = palette[node.kind] ?? '#9be3be'
      const isRoot = node.id === 'nomade'
      const nodeGroup = new THREE.Group()

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.17, 32, 32),
        new THREE.MeshPhysicalMaterial({
          color,
          emissive: color,
          emissiveIntensity: isRoot ? 1.1 : 0.75,
          roughness: 0.22,
          metalness: 0.1,
          clearcoat: 0.85,
          clearcoatRoughness: 0.15,
        }),
      )
      core.userData.nodeId = node.id
      nodeGroup.add(core)

      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.014, 12, 48),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: isRoot ? 0.45 : 0.65,
        }),
      )
      halo.userData.nodeId = node.id
      nodeGroup.add(halo)

      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture,
        color,
        transparent: true,
        opacity: isRoot ? 0.55 : 0.26 + node.weight * 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }))
      const glowSize = isRoot ? 1.75 : 0.95 + node.weight * 0.75
      glow.scale.set(glowSize, glowSize, 1)
      nodeGroup.add(glow)

      const label = createLabelSprite(node.label, color, isRoot)
      label.position.set(0, isRoot ? -0.44 : -0.34, 0)
      nodeGroup.add(label)
      group.add(nodeGroup)

      nodeVisualsRef.current[node.id] = {
        node,
        group: nodeGroup,
        core,
        halo,
        glow,
        label,
        basePos: position.clone(),
        phase: index * 0.9,
      }
    })
  }, [graph])

  return <div className="graph-canvas" ref={hostRef} aria-label="Grafo 3D interativo de memória" />
}
