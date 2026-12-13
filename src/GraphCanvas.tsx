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
  const sceneGroupRef = useRef<THREE.Group | null>(null)
  const selectRef = useRef(onSelect)
  const selectedRef = useRef(selectedId)
  const graphRef = useRef(graph)
  const weightsRef = useRef(new Map<string, number>())
  selectRef.current = onSelect
  selectedRef.current = selectedId
  graphRef.current = graph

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
    sceneGroupRef.current = group
    scene.add(group)
    scene.add(new THREE.AmbientLight(0xb9c9c4, 2.2))
    const pointLight = new THREE.PointLight(0x9be3be, 38, 22)
    pointLight.position.set(2, 4, 6)
    scene.add(pointLight)

    const clearGraph = () => {
      for (const object of [...group.children]) {
        group.remove(object)
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite) {
          object.geometry?.dispose()
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose())
          else object.material.dispose()
        }
      }
    }

    const renderGraph = (nextGraph: MemoryGraph) => {
      clearGraph()
      weightsRef.current = new Map(nextGraph.nodes.map((node) => [node.id, node.weight]))
      const positions = new Map<string, THREE.Vector3>()
      const count = Math.max(nextGraph.nodes.length, 1)
      nextGraph.nodes.forEach((node, index) => {
        const angle = index * Math.PI * (3 - Math.sqrt(5))
        const radius = 3.2 * Math.sqrt((index + 0.5) / count)
        positions.set(
          node.id,
          new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.68, Math.sin(angle * 0.7) * 0.8),
        )
      })

      for (const edge of nextGraph.edges) {
        const source = positions.get(edge.source)
        const target = positions.get(edge.target)
        if (!source || !target) continue
        const geometry = new THREE.BufferGeometry().setFromPoints([source, target])
        const material = new THREE.LineBasicMaterial({ color: '#587365', transparent: true, opacity: 0.38 })
        const line = new THREE.Line(geometry, material)
        line.userData.edgeId = edge.id
        group.add(line)
      }

      nextGraph.nodes.forEach((node) => {
        const color = colors[node.kind] ?? '#9be3be'
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 24, 24),
          new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.7,
            roughness: 0.35,
            metalness: 0.15,
          }),
        )
        sphere.position.copy(positions.get(node.id)!)
        sphere.scale.setScalar(0.8 + node.weight * 0.65)
        sphere.userData.nodeId = node.id
        group.add(sphere)

        const glow = new THREE.Sprite(
          new THREE.SpriteMaterial({
            color,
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
    }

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
    let activePointer: number | null = null
    let startX = 0
    let startY = 0
    let previousX = 0
    let previousY = 0
    let dragged = false
    const onPointerDown = (event: PointerEvent) => {
      if (activePointer !== null) return
      activePointer = event.pointerId
      startX = previousX = event.clientX
      startY = previousY = event.clientY
      dragged = false
      renderer.domElement.setPointerCapture(event.pointerId)
    }
    const onPointerMove = (event: PointerEvent) => {
      if (activePointer !== event.pointerId) return
      const distance = Math.hypot(event.clientX - startX, event.clientY - startY)
      if (distance > 4) dragged = true
      if (dragged) {
        group.rotation.y += (event.clientX - previousX) * 0.004
        group.rotation.x += (event.clientY - previousY) * 0.004
      }
      previousX = event.clientX
      previousY = event.clientY
    }
    const onPointerUp = (event: PointerEvent) => {
      if (activePointer !== event.pointerId) return
      if (!dragged) {
        const bounds = renderer.domElement.getBoundingClientRect()
        pointer.set(
          ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
          -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
        )
        raycaster.setFromCamera(pointer, camera)
        const target = raycaster.intersectObjects(group.children).find((hit) => hit.object.userData.nodeId)
        if (target?.object.userData.nodeId) selectRef.current(target.object.userData.nodeId as string)
      }
      if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId)
      activePointer = null
    }
    const onPointerCancel = () => {
      activePointer = null
      dragged = false
    }
    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerup', onPointerUp)
    renderer.domElement.addEventListener('pointercancel', onPointerCancel)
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
        if (!id || !(object instanceof THREE.Mesh)) return
        const isSelected = selectedRef.current === id
        const scale = 0.8 + (weightsRef.current.get(id) ?? 0.5) * 0.65
        object.scale.setScalar(scale * (isSelected ? 1.28 : 1 + Math.sin(elapsed * 1.5 + object.position.x) * 0.04))
      })
      renderer.render(scene, camera)
    }
    renderGraph(graphRef.current)
    animate()

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel)
      renderer.domElement.removeEventListener('wheel', onWheel)
      clearGraph()
      scene.clear()
      sceneGroupRef.current = null
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  useEffect(() => {
    if (sceneGroupRef.current) {
      const group = sceneGroupRef.current
      for (const object of [...group.children]) {
        group.remove(object)
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite) {
          object.geometry?.dispose()
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose())
          else object.material.dispose()
        }
      }
      weightsRef.current = new Map(graph.nodes.map((node) => [node.id, node.weight]))
      const positions = new Map<string, THREE.Vector3>()
      const count = Math.max(graph.nodes.length, 1)
      graph.nodes.forEach((node, index) => {
        const angle = index * Math.PI * (3 - Math.sqrt(5))
        const radius = 3.2 * Math.sqrt((index + 0.5) / count)
        positions.set(node.id, new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.68, Math.sin(angle * 0.7) * 0.8))
      })
      graph.edges.forEach((edge) => {
        const source = positions.get(edge.source)
        const target = positions.get(edge.target)
        if (!source || !target) return
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([source, target]),
          new THREE.LineBasicMaterial({ color: '#587365', transparent: true, opacity: 0.38 }),
        )
        line.userData.edgeId = edge.id
        group.add(line)
      })
      graph.nodes.forEach((node) => {
        const color = colors[node.kind] ?? '#9be3be'
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 24, 24),
          new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.7,
            roughness: 0.35,
            metalness: 0.15,
          }),
        )
        sphere.position.copy(positions.get(node.id)!)
        sphere.scale.setScalar(0.8 + node.weight * 0.65)
        sphere.userData.nodeId = node.id
        group.add(sphere)
        const glow = new THREE.Sprite(
          new THREE.SpriteMaterial({ color, transparent: true, opacity: 0.16 + node.weight * 0.12, depthWrite: false }),
        )
        glow.position.copy(sphere.position)
        glow.scale.set(0.75 + node.weight * 0.6, 0.75 + node.weight * 0.6, 1)
        glow.userData.nodeId = node.id
        group.add(glow)
      })
    }
  }, [graph])

  return <div className="graph-canvas" ref={hostRef} aria-label="Grafo 3D interativo de memória" />
}
