import { afterEach, describe, it, expect, beforeEach } from 'vitest'
import { HTMLLayer } from '../src/html-layer.js'
import type { HTMLLayerDef } from '../src/html-layer.js'
import type { ViewportRegion } from '@gwenjs/schema'
import { closeSessions, inner, openSession } from './support/host.js'

describe('HTMLLayer', () => {
  let layer: HTMLLayer

  beforeEach(() => {
    layer = new HTMLLayer('hud', { order: 100 })
  })

  it('creates a div element', () => {
    expect(layer.element.tagName).toBe('DIV')
  })

  it('sets data-gwen-layer attribute', () => {
    expect(layer.element.getAttribute('data-gwen-layer')).toBe('renderer:html:hud')
  })

  it('allocates a container element for each entity slot', () => {
    const container = layer.allocate('entity-1')
    expect(container).toBeInstanceOf(HTMLElement)
    expect(layer.element.contains(container)).toBe(true)
  })

  it('returns the same container for the same slot key', () => {
    const a = layer.allocate('entity-1')
    const b = layer.allocate('entity-1')
    expect(a).toBe(b)
  })

  it('releases a container and removes it from the DOM', () => {
    const container = layer.allocate('entity-1')
    layer.release('entity-1')
    expect(layer.element.contains(container)).toBe(false)
  })

  it('is a no-op to release an unknown slot', () => {
    expect(() => layer.release('unknown')).not.toThrow()
  })

  it('tracks visible state per slot', () => {
    layer.allocate('entity-1')
    layer.setVisible('entity-1', false)
    const container = layer.allocate('entity-1')
    expect(container.style.display).toBe('none')
    layer.setVisible('entity-1', true)
    expect(container.style.display).not.toBe('none')
  })

  it('returns the number of active slots', () => {
    expect(layer.activeCount).toBe(0)
    layer.allocate('a')
    layer.allocate('b')
    expect(layer.activeCount).toBe(2)
    layer.release('a')
    expect(layer.activeCount).toBe(1)
  })
})

describe('HTMLLayer — world coordinate', () => {
  let layer: HTMLLayer

  beforeEach(() => {
    layer = new HTMLLayer('game', { order: 10, coordinate: 'world' })
  })

  it('creates an outer overflow-hidden element', () => {
    expect(layer.element.style.overflow).toBe('hidden')
    expect(layer.element.style.position).toBe('absolute')
  })

  it('mounts an inner transform div as first child of element', () => {
    const inner = layer.element.firstElementChild as HTMLElement
    expect(inner).toBeTruthy()
    expect(inner.style.position).toBe('absolute')
    expect(inner.style.transformOrigin).toBe('0 0')
  })

  it('allocates entity slots inside the inner div, not the outer element', () => {
    const slot = layer.allocate('e1')
    const inner = layer.element.firstElementChild as HTMLElement
    expect(inner.contains(slot)).toBe(true)
    expect([...layer.element.children].includes(slot)).toBe(false)
  })

  it('element.contains(slot) is still true (transitive)', () => {
    const slot = layer.allocate('e1')
    expect(layer.element.contains(slot)).toBe(true)
  })

  it('applyTransform sets inner div transform and outer clip region', () => {
    layer.applyTransform(100, 50, 1, 800, 600, { x: 0, y: 0, width: 1, height: 1 } as ViewportRegion)
    const inner = layer.element.firstElementChild as HTMLElement
    expect(inner.style.transform).toBe('translate(300px, 250px) scale(1)')
    expect(layer.element.style.left).toBe('0px')
    expect(layer.element.style.top).toBe('0px')
    expect(layer.element.style.width).toBe('800px')
    expect(layer.element.style.height).toBe('600px')
    expect(layer.element.style.right).toBe('auto')
    expect(layer.element.style.bottom).toBe('auto')
  })

  it('applyTransform applies zoom scaling', () => {
    layer.applyTransform(100, 50, 2, 800, 600, { x: 0, y: 0, width: 1, height: 1 } as ViewportRegion)
    const inner = layer.element.firstElementChild as HTMLElement
    expect(inner.style.transform).toBe('translate(350px, 275px) scale(0.5)')
  })

  it('applyTransform with zoom 2 magnifies the world by 2', () => {
    layer.applyTransform(100, 50, 2, 800, 600, { x: 0, y: 0, width: 1, height: 1 } as ViewportRegion)
    const inner = layer.element.firstElementChild as HTMLElement
    // 800 / 2 - 100 * 2 = 200 and 600 / 2 - 50 * 2 = 200
    expect(inner.style.transform).toBe('translate(200px, 200px) scale(2)')
  })

  it('applyTransform handles non-full-screen viewport region', () => {
    layer.applyTransform(0, 0, 1, 800, 600, { x: 0, y: 0, width: 0.5, height: 1 } as ViewportRegion)
    const inner = layer.element.firstElementChild as HTMLElement
    expect(inner.style.transform).toBe('translate(200px, 300px) scale(1)')
    expect(layer.element.style.width).toBe('400px')
  })

  it('applyTransform resets right and bottom to prevent inset:0 conflict', () => {
    layer.applyTransform(0, 0, 1, 800, 600, { x: 0, y: 0, width: 0.5, height: 1 } as ViewportRegion)
    expect(layer.element.style.right).toBe('auto')
    expect(layer.element.style.bottom).toBe('auto')
  })

  it('applyTransform is a no-op on screen layers without viewportId', () => {
    const screenLayer = new HTMLLayer('hud', { order: 100 })
    screenLayer.applyTransform(100, 50, 1, 800, 600, { x: 0, y: 0, width: 1, height: 1 } as ViewportRegion)
    expect(screenLayer.element.style.transform).toBe('')
  })
})

describe('HTMLLayer — clearSlots', () => {
  it('releases all active slots and removes them from the DOM', () => {
    const layer = new HTMLLayer('game', { order: 10, coordinate: 'world' })
    layer.allocate('a')
    layer.allocate('b')
    layer.clearSlots()
    expect(layer.activeCount).toBe(0)
    expect(layer.element.querySelectorAll('[data-gwen-slot]').length).toBe(0)
  })

  it('is a no-op when there are no slots', () => {
    const layer = new HTMLLayer('hud', { order: 100 })
    expect(() => layer.clearSlots()).not.toThrow()
  })
})

describe('HTMLLayer — setLayerVisible', () => {
  it('hides the layer element', () => {
    const layer = new HTMLLayer('hud', { order: 100 })
    layer.setLayerVisible(false)
    expect(layer.element.style.display).toBe('none')
  })

  it('shows the layer element after hiding it', () => {
    const layer = new HTMLLayer('hud', { order: 100 })
    layer.setLayerVisible(false)
    layer.setLayerVisible(true)
    expect(layer.element.style.display).toBe('')
  })

  it('suspends allocate() while hidden — returns detached dummy slot, not a live DOM node', () => {
    const layer = new HTMLLayer('world', { order: 10, coordinate: 'world' })
    layer.setLayerVisible(false)

    const dummy = layer.allocate('entity-1')
    // Dummy slot must not be inside any document element
    expect(document.body.contains(dummy)).toBe(false)
    expect(layer.element.contains(dummy)).toBe(false)
  })

  it('resume allocate() after setLayerVisible(true) — new slots go into the DOM', () => {
    const layer = new HTMLLayer('world', { order: 10, coordinate: 'world' })
    const container = document.createElement('div')
    document.body.appendChild(container)
    container.appendChild(layer.element)

    layer.setLayerVisible(false)
    layer.allocate('entity-1') // no-op while suspended

    layer.setLayerVisible(true)
    const slot = layer.allocate('entity-1')
    expect(layer.element.contains(slot)).toBe(true)

    container.remove()
  })
})

describe('HTMLLayerDef — type compatibility', () => {
  it('accepts a plain LayerDef without viewportId (backward-compatible)', () => {
    const def: HTMLLayerDef = { order: 10 }
    expect(() => new HTMLLayer('test', def)).not.toThrow()
  })

  it('accepts a def with viewportId', () => {
    const def: HTMLLayerDef = { order: 10, viewportId: 'p1' }
    expect(() => new HTMLLayer('test', def)).not.toThrow()
  })
})

describe('HTMLLayer — screen layer with viewportId', () => {
  it('clips the layer to the viewport region', () => {
    const layer = new HTMLLayer('hud_p1', { order: 100, viewportId: 'p1' })
    layer.applyTransform(0, 0, 1, 800, 600, { x: 0, y: 0, width: 0.5, height: 1 } as ViewportRegion)
    expect(layer.element.style.position).toBe('absolute')
    expect(layer.element.style.overflow).toBe('hidden')
    expect(layer.element.style.left).toBe('0px')
    expect(layer.element.style.top).toBe('0px')
    expect(layer.element.style.width).toBe('400px')
    expect(layer.element.style.height).toBe('600px')
    expect(layer.element.style.right).toBe('auto')
    expect(layer.element.style.bottom).toBe('auto')
  })

  it('does NOT apply a camera transform to the element', () => {
    const layer = new HTMLLayer('hud_p1', { order: 100, viewportId: 'p1' })
    layer.applyTransform(100, 50, 2, 800, 600, { x: 0, y: 0, width: 0.5, height: 1 } as ViewportRegion)
    expect(layer.element.style.transform).toBe('')
  })

  it('screen layer without viewportId is fully untouched by applyTransform', () => {
    const layer = new HTMLLayer('overlay', { order: 200 })
    layer.applyTransform(100, 50, 1, 800, 600, { x: 0, y: 0, width: 1, height: 1 } as ViewportRegion)
    expect(layer.element.style.position).toBe('')
    expect(layer.element.style.left).toBe('')
  })
})

describe('HTMLLayer — world layer without a camera (real engine)', () => {
  afterEach(closeSessions)

  it('a world layer with no camera puts world (0,0) at the viewport centre after the first render', async () => {
    const { handle, container } = await openSession()
    await handle.advance(1, 1 / 60)
    expect(inner(container, 'world').style.transform).toBe('translate(400px, 300px) scale(1)')
  })

  it('a static world layer of a viewport added at runtime is centred at once, without a camera', async () => {
    const { handle, container } = await openSession({
      layers: { world_p2: { order: 10, coordinate: 'world', viewportId: 'p2' } },
    })
    await handle.advance(1, 1 / 60)
    handle.engine.inject('viewportManager').set('p2', { x: 0, y: 0, width: 0.5, height: 1 })
    // 400 / 2 and 600 / 2, before any further render
    expect(inner(container, 'world_p2').style.transform).toBe('translate(200px, 300px) scale(1)')
  })
})
