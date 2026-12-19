/* Qwen4 Games — shared Xbox / Gamepad API bridge.
 * Selects the controller that produces the first fresh button press.
 * The selected controller remains active until it disconnects.
 */
(() => {
  'use strict';
  if (window.__QWEN4_GAMEPAD__) return;
  window.__QWEN4_GAMEPAD__ = true;

  if (!('getGamepads' in navigator)) {
    console.warn('[Gamepad] This browser does not expose the Gamepad API.');
    return;
  }

  const DEAD_ZONE_ON = 0.55;
  const DEAD_ZONE_OFF = 0.35;
  const BUTTON_ON = 0.5;
  const previous = new Map();
  const heldKeys = new Set();
  let activeIndex = null;
  let activeId = '';
  let raf = 0;
  let cursorX = innerWidth / 2;
  let cursorY = innerHeight / 2;
  let lastFrame = 0;

  // Standard Gamepad mapping (Xbox / XInput browsers expose this as "standard").
  const buttonKeys = new Map([
    [0, 'Space'],       // A — primary action / jump / confirm
    [1, 'Escape'],      // B — back / pause
    [2, 'KeyE'],        // X — secondary action
    [3, 'KeyQ'],        // Y — special action
    [4, 'ShiftLeft'],   // LB
    [5, 'ShiftRight'],  // RB
    [6, 'KeyF'],        // LT
    [7, 'KeyG'],        // RT
    [8, 'Tab'],         // View / Back
    [9, 'Enter'],       // Menu / Start
    [10, 'ControlLeft'],// L3
    [11, 'KeyR']        // R3
  ]);
  const axisKeys = [
    ['ArrowLeft', 'KeyA'],
    ['ArrowRight', 'KeyD'],
    ['ArrowUp', 'KeyW'],
    ['ArrowDown', 'KeyS']
  ];

  function keyValue(code) {
    if (code === 'Space') return ' ';
    if (code.startsWith('Key')) return code.slice(3).toLowerCase();
    if (code.startsWith('Arrow')) return code.slice(5);
    if (code === 'Enter') return 'Enter';
    if (code === 'Escape') return 'Escape';
    if (code === 'Tab') return 'Tab';
    if (code.startsWith('Shift')) return 'Shift';
    if (code.startsWith('Control')) return 'Control';
    return code;
  }

  function sendKey(type, code) {
    const event = new KeyboardEvent(type, {
      key: keyValue(code),
      code,
      bubbles: true,
      cancelable: true,
      repeat: false
    });
    window.dispatchEvent(event);
  }

  function press(code) {
    if (heldKeys.has(code)) return;
    heldKeys.add(code);
    sendKey('keydown', code);
  }

  function release(code) {
    if (!heldKeys.has(code)) return;
    heldKeys.delete(code);
    sendKey('keyup', code);
  }

  function releaseAll() {
    for (const code of [...heldKeys]) release(code);
  }

  function pressed(button) {
    return !!button && (button.pressed || button.value > BUTTON_ON);
  }

  function buttonSnapshot(pad) {
    return (pad.buttons || []).map(pressed);
  }

  function anyNewButtonPress(pad) {
    const now = buttonSnapshot(pad);
    const before = previous.get(pad.index) || [];
    const fresh = now.some((isDown, i) => isDown && !before[i]);
    previous.set(pad.index, now);
    return fresh;
  }

  function emitPointerMove() {
    const x = Math.max(0, Math.min(innerWidth, cursorX));
    const y = Math.max(0, Math.min(innerHeight, cursorY));
    const target = document.elementFromPoint(x, y) || document;
    const init = { clientX: x, clientY: y, bubbles: true, cancelable: true, view: window };
    target.dispatchEvent(new MouseEvent('mousemove', init));
    target.dispatchEvent(new PointerEvent('pointermove', {
      ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true
    }));
  }

  function applyAxis(pad, axisIndex, negativeCodes, positiveCodes, dt) {
    const value = pad.axes?.[axisIndex] || 0;
    const negativeActive = negativeCodes.some(code => heldKeys.has(code));
    const positiveActive = positiveCodes.some(code => heldKeys.has(code));
    const negative = negativeActive ? value < -DEAD_ZONE_OFF : value < -DEAD_ZONE_ON;
    const positive = positiveActive ? value > DEAD_ZONE_OFF : value > DEAD_ZONE_ON;
    for (const code of negativeCodes) negative ? press(code) : release(code);
    for (const code of positiveCodes) positive ? press(code) : release(code);
  }

  function applyDpad(pad) {
    const mapping = [[12,'ArrowUp'],[13,'ArrowDown'],[14,'ArrowLeft'],[15,'ArrowRight']];
    for (const [index, code] of mapping) {
      pressed(pad.buttons[index]) ? press(code) : release(code);
    }
  }

  function applyButtons(pad) {
    for (const [index, code] of buttonKeys) {
      pressed(pad.buttons[index]) ? press(code) : release(code);
    }
    applyDpad(pad);
  }

  function applySticks(pad, dt) {
    // Left stick mirrors both common keyboard layouts (WASD and arrow keys).
    applyAxis(pad, 0, ['ArrowLeft','KeyA'], ['ArrowRight','KeyD'], dt);
    applyAxis(pad, 1, ['ArrowUp','KeyW'], ['ArrowDown','KeyS'], dt);

    // Right stick behaves like a mouse for aiming games.
    const rx = pad.axes?.[2] || 0;
    const ry = pad.axes?.[3] || 0;
    if (Math.abs(rx) > 0.12 || Math.abs(ry) > 0.12) {
      const elapsed = Math.min(dt || 16, 50);
      cursorX += rx * elapsed * 0.75;
      cursorY += ry * elapsed * 0.75;
      emitPointerMove();
    }
  }

  function getPads() {
    return Array.from(navigator.getGamepads() || []).filter(Boolean);
  }

  function chooseController(pads) {
    if (activeIndex !== null) return;
    // Enumeration order is only a tie-breaker when two controllers are first
    // observed pressed in the same polling frame.
    for (const pad of pads) {
      if (anyNewButtonPress(pad)) {
        activeIndex = pad.index;
        activeId = pad.id || 'Unknown controller';
        console.info('[Gamepad] Active controller:', activeId, 'index:', activeIndex);
        window.dispatchEvent(new CustomEvent('qwen4gamepadconnected', {
          detail: { index: activeIndex, id: activeId, mapping: pad.mapping || '' }
        }));
        return;
      }
    }
  }

  function poll(time) {
    const dt = lastFrame ? Math.min(time - lastFrame, 50) : 16;
    lastFrame = time;
    const pads = getPads();

    // Observe button edges on every controller until one wins selection.
    if (activeIndex === null) {
      chooseController(pads);
    } else {
      const active = pads.find(pad => pad.index === activeIndex);
      if (!active) {
        const old = { index: activeIndex, id: activeId };
        releaseAll();
        activeIndex = null;
        activeId = '';
        window.dispatchEvent(new CustomEvent('qwen4gamepaddisconnected', { detail: old }));
        // Do not silently transfer control: another pad must make a fresh press.
      } else {
        applyButtons(active);
        applySticks(active, dt);
      }
    }

    // Keep edge snapshots current even while another controller is active.
    if (activeIndex !== null) {
      for (const pad of pads) {
        if (pad.index !== activeIndex) previous.set(pad.index, buttonSnapshot(pad));
      }
    }
    raf = requestAnimationFrame(poll);
  }

  window.addEventListener('gamepaddisconnected', event => {
    if (activeIndex === event.gamepad.index) {
      releaseAll();
      const old = { index: activeIndex, id: activeId };
      activeIndex = null;
      activeId = '';
      window.dispatchEvent(new CustomEvent('qwen4gamepaddisconnected', { detail: old }));
    }
    previous.delete(event.gamepad.index);
  });

  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });

  window.Qwen4Gamepad = {
    get activeIndex() { return activeIndex; },
    get activeId() { return activeId; },
    get connected() { return activeIndex !== null; },
    release: releaseAll
  };

  raf = requestAnimationFrame(poll);
})();
