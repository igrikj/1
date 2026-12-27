// Keyboard + mouse, second keyboard half, gamepads, touch. Each source fills the same small record.
import { clamp } from './core.js';
const down = new Set(); const hits = new Set();
addEventListener('keydown', e => { if (e.target.closest?.('input,textarea')) return; if (!e.repeat) hits.add(e.code); down.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Slash', 'Quote'].includes(e.code)) e.preventDefault(); });
addEventListener('keyup', e => down.delete(e.code)); addEventListener('blur', () => down.clear());
const K = { a: { u: 'KeyW', d: 'KeyS', l: 'KeyA', r: 'KeyD', jump: ['Space'], claw: ['KeyE', 'KeyF'], crouch: ['ShiftLeft', 'KeyC'], meow: ['KeyQ'] }, b: { u: 'ArrowUp', d: 'ArrowDown', l: 'ArrowLeft', r: 'ArrowRight', jump: ['Enter', 'Numpad0'], claw: ['Slash', 'Numpad1'], crouch: ['ShiftRight', 'Numpad2'], meow: ['Period', 'Numpad3'] } };
/** The pointer stays on the screen: left button = go there, right button held = turn the lens. It counts only once it has been moved in play and fades out when nobody touches it, so a game on keys alone is never led by a forgotten cursor. */
export const mouse = { x: 0, y: 0, dx: 0, dy: 0, wheel: 0, go: false, tap: false, click: false, drag: false, over: false, at: -1e9, last: 0, far: 0, on() { return this.go || this.drag || this.over && performance.now() - this.at < 25000; }, off() { this.at = -1e9; this.far = 0; this.go = this.tap = this.click = this.drag = false; } };
export const touch = { on: matchMedia('(pointer: coarse)').matches, x: 0, y: 0, jump: false, claw: false, crouch: false, meow: false, dx: 0, dy: 0 };
export function bindCanvas(c, active) {
  const M = mouse; let t0 = 0; const up = () => { M.go = M.drag = false; };
  c.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || !active()) return; M.x = e.clientX; M.y = e.clientY; M.over = true; M.at = performance.now(); if (e.button === 0) { M.go = M.tap = true; t0 = M.at; } if (e.button === 2) M.drag = true; try { c.setPointerCapture(e.pointerId); } catch { } }); // pressing the second button of two arrives as a move
  addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const now = performance.now(), dx = clamp(e.movementX, -120, 120), dy = clamp(e.movementY, -120, 120); M.over = e.target === c; if (M.over || M.go) { M.far = (now - M.last < 600 ? M.far : 0) + Math.hypot(e.clientX - M.x, e.clientY - M.y); M.x = e.clientX; M.y = e.clientY; } if (e.buttons || active()) { if (M.go !== !!(e.buttons & 1) && active() && (e.target === c || M.go)) { M.go = !!(e.buttons & 1); if (M.go) M.tap = true; } M.drag = !!(e.buttons & 2) && (M.drag || e.target === c); } else up(); M.last = now; if (M.far > 8) M.at = now; if (M.drag) { M.dx += dx; M.dy += dy; } });
  addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') return; if (M.go && e.button === 0 && performance.now() - t0 < 280) M.click = true; up(); }); addEventListener('pointercancel', up); addEventListener('blur', up); document.documentElement.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') M.over = false; }); c.addEventListener('contextmenu', e => e.preventDefault()); addEventListener('wheel', e => { M.wheel += Math.sign(e.deltaY); }, { passive: true });
}
/** On-screen stick on the left half, look by dragging the right half, buttons under the right thumb. */
export function bindTouch(root, stick, knob, btns) {
  let sid = null, lid = null, ox = 0, oy = 0, lx = 0, ly = 0; const R = 54;
  root.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || e.target.closest('button')) return; e.preventDefault(); if (e.clientX < innerWidth * .45 && sid === null) { sid = e.pointerId; ox = e.clientX; oy = e.clientY; stick.style.left = ox + 'px'; stick.style.top = oy + 'px'; stick.classList.add('on'); knob.style.transform = ''; } else if (lid === null) { lid = e.pointerId; lx = e.clientX; ly = e.clientY; } try { root.setPointerCapture(e.pointerId); } catch { } });
  root.addEventListener('pointermove', e => { if (e.pointerId === sid) { let x = e.clientX - ox, y = e.clientY - oy; const l = Math.hypot(x, y); if (l > R) { x *= R / l; y *= R / l; } knob.style.transform = `translate(${x}px,${y}px)`; touch.x = x / R; touch.y = -y / R; if (Math.hypot(touch.x, touch.y) < .12) touch.x = touch.y = 0; } else if (e.pointerId === lid) { touch.dx += e.clientX - lx; touch.dy += e.clientY - ly; lx = e.clientX; ly = e.clientY; } });
  const up = e => { if (e.pointerId === sid) { sid = null; touch.x = touch.y = 0; stick.classList.remove('on'); knob.style.transform = ''; } if (e.pointerId === lid) lid = null; }; root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
  for (const [k, el] of Object.entries(btns)) { const on = e => { e.preventDefault(); if (k === 'crouch') { touch.crouch = !touch.crouch; el.classList.toggle('held', touch.crouch); } else { touch[k] = true; el.classList.add('held'); } try { navigator.vibrate?.(8); } catch { } }, off = () => { if (k !== 'crouch') { touch[k] = false; el.classList.remove('held'); } }; el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off); }
}
const pads = () => { try { return [...(navigator.getGamepads?.() || [])].filter(Boolean); } catch { return []; } };
export const padCount = () => pads().length;
const dz = v => Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84;
/** dev: 'kbm' | 'kb2' | 'touch' | 'pad0'.. ; returns look deltas in radians */
export function read(dev, I, sens = 1) {
  let lx = 0, ly = 0, w = 0; I.x = I.y = 0; I.jump = I.claw = I.crouch = I.meow = false; const any = a => a.some(k => down.has(k) || hits.has(k));
  const kb = k => { I.x += (down.has(k.r) ? 1 : 0) - (down.has(k.l) ? 1 : 0); I.y += (down.has(k.u) ? 1 : 0) - (down.has(k.d) ? 1 : 0); I.jump ||= any(k.jump); I.claw ||= any(k.claw); I.crouch ||= any(k.crouch); I.meow ||= any(k.meow); };
  if (dev === 'kbm' || dev === 'all') { kb(K.a); lx += mouse.dx * .0024; ly += mouse.dy * .0021; w = mouse.wheel; if (dev === 'all') { const s = { ...I }; if (down.has('ArrowUp')) I.y = 1; if (down.has('ArrowDown')) I.y = -1; if (down.has('ArrowLeft')) I.x = -1; if (down.has('ArrowRight')) I.x = 1; } mouse.dx = mouse.dy = mouse.wheel = 0; }
  if (dev === 'kb2') kb(K.b); if (dev === 'touch' || dev === 'all') { if (touch.x || touch.y) { I.x = touch.x; I.y = touch.y; mouse.off(); } I.jump ||= touch.jump; I.claw ||= touch.claw; I.crouch ||= touch.crouch; I.meow ||= touch.meow; lx += touch.dx * .0062; ly += touch.dy * .0052; touch.dx = touch.dy = 0; }
  const g = dev.startsWith('pad') ? pads()[+dev.slice(3)] : dev === 'all' ? pads()[0] : null; if (g) { const b = i => g.buttons[i]?.pressed; const x = dz(g.axes[0] || 0), y = dz(g.axes[1] || 0); if (dev === 'all' && (x || y || g.buttons.some(q => q.pressed))) mouse.off(); if (x || y) { I.x = x; I.y = -y; } if (b(12)) I.y = 1; if (b(13)) I.y = -1; if (b(14)) I.x = -1; if (b(15)) I.x = 1; I.jump ||= b(0); I.claw ||= b(7) || b(5) || b(2); I.crouch ||= b(6) || b(4) || b(1); I.meow ||= b(3); lx += dz(g.axes[2] || 0) * .045; ly += dz(g.axes[3] || 0) * .032; }
  return { lx: lx * sens, ly: ly * sens, w };
}
export const flush = () => hits.clear();
export const hit = c => hits.has(c);
