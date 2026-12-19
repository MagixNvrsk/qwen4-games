/* Qwen4 Games — shared Xbox / Gamepad API bridge.
 * First fresh button press wins; active controller is locked until disconnect.
 */
(() => {
  'use strict';
  if (window.__QWEN4_GAMEPAD__) return;
  window.__QWEN4_GAMEPAD__ = true;
  if (!navigator.getGamepads) {
    console.warn('[Gamepad] Gamepad API unavailable.');
    return;
  }

  const BUTTON_ON = 0.5;
  const AXIS_ON = 0.55;
  const AXIS_OFF = 0.35;
  const buttonKeys = new Map([
    [0, 'Space'], [1, 'Escape'], [2, 'KeyE'], [3, 'KeyQ'],
    [4, 'ShiftLeft'], [5, 'ShiftRight'], [6, 'KeyF'], [7, 'KeyG'],
    [8, 'Tab'], [9, 'Enter'], [10, 'ControlLeft'], [11, 'KeyR']
  ]);
  const dpad = [[12,'ArrowUp'],[13,'ArrowDown'],[14,'ArrowLeft'],[15,'ArrowRight']];
  const previous = new Map();
  const axisLatch = new Map();
  const held = new Set();
  let activeIndex = null;
  let activeId = '';
  let lastTime = 0;
  let cursorX = innerWidth / 2;
  let cursorY = innerHeight / 2;

  function keyName(code) {
    if (code === 'Space') return ' ';
    if (code.startsWith('Key')) return code.slice(3).toLowerCase();
    if (code.startsWith('Arrow')) return code.slice(5);
    if (code.startsWith('Shift')) return 'Shift';
    if (code.startsWith('Control')) return 'Control';
    return code;
  }
  function dispatch(type, code) {
    window.dispatchEvent(new KeyboardEvent(type, {
      key: keyName(code), code, bubbles: true, cancelable: true
    }));
  }
  function reconcile(next) {
    for (const code of held) if (!next.has(code)) dispatch('keyup', code);
    for (const code of next) if (!held.has(code)) dispatch('keydown', code);
    held.clear();
    for (const code of next) held.add(code);
  }
  function releaseAll() { reconcile(new Set()); }
  function isPressed(button) {
    return !!button && (button.pressed || button.value > BUTTON_ON);
  }
  function snapshot(pad) { return (pad.buttons || []).map(isPressed); }
  function findFirstButtonPress(pads) {
    for (const pad of pads) {
      const now = snapshot(pad);
      const old = previous.get(pad.index) || [];
      const fresh = now.some((down, i) => down && !old[i]);
      previous.set(pad.index, now);
      if (fresh) return pad;
    }
    return null;
  }
  function updateAxis(pad, axis, negative, positive, next) {
    const value = pad.axes?.[axis] || 0;
    const stateKey = pad.index + ':' + axis;
    const was = axisLatch.get(stateKey) || 0;
    let state = was;
    if (value < -AXIS_ON) state = -1;
    else if (value > AXIS_ON) state = 1;
    else if (Math.abs(value) < AXIS_OFF) state = 0;
    axisLatch.set(stateKey, state);
    if (state < 0) negative.forEach(code => next.add(code));
    if (state > 0) positive.forEach(code => next.add(code));
  }
  function movePointer(pad, dt) {
    const x = pad.axes?.[2] || 0;
    const y = pad.axes?.[3] || 0;
    if (Math.abs(x) < 0.12 && Math.abs(y) < 0.12) return;
    cursorX = Math.max(0, Math.min(innerWidth, cursorX + x * dt * 0.75));
    cursorY = Math.max(0, Math.min(innerHeight, cursorY + y * dt * 0.75));
    const init = { clientX: cursorX, clientY: cursorY, bubbles: true, cancelable: true, view: window };
    const target = document.elementFromPoint(cursorX, cursorY) || document;
    target.dispatchEvent(new MouseEvent('mousemove', init));
    if (typeof PointerEvent !== 'undefined') {
      target.dispatchEvent(new PointerEvent('pointermove', {
        ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true
      }));
    }
  }
  function applyPad(pad, dt) {
    const next = new Set();
    for (const [index, code] of buttonKeys) if (isPressed(pad.buttons[index])) next.add(code);
    for (const [index, code] of dpad) if (isPressed(pad.buttons[index])) next.add(code);
    // Mirror left stick to both keyboard layouts used throughout the game collection.
    updateAxis(pad, 0, ['ArrowLeft','KeyA'], ['ArrowRight','KeyD'], next);
    updateAxis(pad, 1, ['ArrowUp','KeyW'], ['ArrowDown','KeyS'], next);
    reconcile(next);
    movePointer(pad, dt);
  }
  function padsNow() { return Array.from(navigator.getGamepads() || []).filter(Boolean); }

  function frame(time) {
    const dt = lastTime ? Math.min(time - lastTime, 50) : 16;
    lastTime = time;
    const pads = padsNow();
    if (activeIndex === null) {
      const winner = findFirstButtonPress(pads);
      if (winner) {
        activeIndex = winner.index;
        activeId = winner.id || 'Unknown controller';
        console.info('[Gamepad] Selected first controller to receive a button press:', activeId, activeIndex);
        window.dispatchEvent(new CustomEvent('qwen4gamepadconnected', {
          detail: { index: activeIndex, id: activeId, mapping: winner.mapping || '' }
        }));
        applyPad(winner, dt);
      }
    } else {
      const active = pads.find(pad => pad.index === activeIndex);
      if (!active) {
        const old = { index: activeIndex, id: activeId };
        releaseAll();
        activeIndex = null;
        activeId = '';
        window.dispatchEvent(new CustomEvent('qwen4gamepaddisconnected', { detail: old }));
      } else {
        // Keep non-active snapshots current so a held button cannot steal focus later.
        for (const pad of pads) if (pad.index !== activeIndex) previous.set(pad.index, snapshot(pad));
        applyPad(active, dt);
      }
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener('gamepaddisconnected', event => {
    previous.delete(event.gamepad.index);
    if (activeIndex === event.gamepad.index) {
      const old = { index: activeIndex, id: activeId };
      releaseAll();
      activeIndex = null;
      activeId = '';
      window.dispatchEvent(new CustomEvent('qwen4gamepaddisconnected', { detail: old }));
    }
  });
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

  window.Qwen4Gamepad = {
    get activeIndex() { return activeIndex; },
    get activeId() { return activeId; },
    get connected() { return activeIndex !== null; },
    release: releaseAll
  };
  requestAnimationFrame(frame);
})();
