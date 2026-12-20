/* Qwen4 Games — shared Xbox / Gamepad API bridge.
 * First fresh button press wins; active controller is locked until disconnect.
 * Also provides generic focus navigation for HTML game menus and dialogs.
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
    [8, 'Tab'], [9, 'Enter'], [10, 'KeyM'], [11, 'KeyR']
  ]);
  const dpad = [[12,'ArrowUp'],[13,'ArrowDown'],[14,'ArrowLeft'],[15,'ArrowRight']];
  const previous = new Map();
  const previousAxes = new Map();
  // Only the exact fresh buttons that selected the first controller may activate UI.
  let initialButtons = new Set();
  const axisLatch = new Map();
  const held = new Set();
  const uiConsumedButtons = new Set();
  const uiConsumedKeys = new Set();
  let activeIndex = null;
  // Select toggles focus-based navigation for in-game option panels on demand.
  // null means use the game's automatic/menu-state detection until the player overrides it.
  let uiModeOverride = null;
  let activeId = '';
  let lastTime = 0;
  let lastUiScan = -Infinity;
  let cachedUiControls = [];
  let cursorX = innerWidth / 2;
  let cursorY = innerHeight / 2;

  function keyName(code) {
    if (code === 'Space') return ' ';
    if (code.startsWith('Key')) return code.slice(3).toLowerCase();
    if (code.startsWith('Arrow')) return code;
    if (code.startsWith('Shift')) return 'Shift';
    if (code.startsWith('Control')) return 'Control';
    return code;
  }
  function dispatch(type, code) {
    const target = document.activeElement && document.activeElement !== document
      ? document.activeElement : document.body || document.documentElement;
    target.dispatchEvent(new KeyboardEvent(type, {
      key: keyName(code), code, bubbles: true, cancelable: true, composed: true
    }));
  }
  function reconcile(next) {
    for (const code of held) if (!next.has(code)) dispatch('keyup', code);
    for (const code of next) if (!held.has(code)) dispatch('keydown', code);
    held.clear();
    for (const code of next) held.add(code);
  }
  function dispatchHoldEvent(type) {
    const target = document.elementFromPoint(cursorX, cursorY) || document.body || document.documentElement;
    const init = { bubbles: true, cancelable: true, clientX: cursorX, clientY: cursorY, button: 0, buttons: type.endsWith('down') ? 1 : 0, view: window };
    if (pointerHoldProfile && typeof PointerEvent !== 'undefined') {
      target.dispatchEvent(new PointerEvent(type, { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    } else {
      target.dispatchEvent(new MouseEvent(type, init));
    }
  }
  function releaseAll() {
    reconcile(new Set());
    if (pointerHeld) { dispatchHoldEvent(pointerHoldProfile ? 'pointerup' : 'mouseup'); pointerHeld = false; }
  }
  function isPressed(button) {
    return !!button && (button.pressed || button.value > BUTTON_ON);
  }
  function snapshot(pad) { return (pad.buttons || []).map(isPressed); }
  function findFirstInput(pads) {
    for (const pad of pads) {
      const now = snapshot(pad);
      const old = previous.get(pad.index) || [];
      const axes = Array.from(pad.axes || []);
      const oldAxes = previousAxes.get(pad.index) || [];
      const freshButton = now.some((down, i) => down && !old[i]);
      const freshAxis = axes.some((value, i) =>
        Math.abs(value) > AXIS_ON && Math.abs(oldAxes[i] || 0) <= AXIS_ON
      );
      previous.set(pad.index, now);
      previousAxes.set(pad.index, axes);
      if (freshButton || freshAxis) {
        initialButtons = new Set(now.flatMap((down, i) => down && !old[i] ? [i] : []));
        return pad;
      }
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

  const UI_SELECTOR = [
    '[role="dialog"]', '[aria-modal="true"]', '.modal', '.overlay', '.screen', '[id="screen" i]',
    '.menu', '.lv', '.sk', '[id*="menu" i]', '[id*="select" i]', '[id*="pause" i]',
    '[id*="start" i]', '[id*="levels" i]', '[id*="brief" i]',
    '[id*="result" i]', '[id*="over" i]', '[id*="win" i]', '[id*="lose" i]', '#grid'
  ].join(',');
  const CONTROL_SELECTOR = 'button, [role="button"], [role="menuitem"], [role="option"], a[href], input:not([type="hidden"]), select, textarea, [onclick], [data-level], [data-action], [tabindex]:not([tabindex="-1"])';
  const nativeMagixPadProfile = /\/magix\/[^/]+\.html$/.test(window.location.pathname) &&
    !/\/magix\/(dots|ufo-raid-fps|valleys-of-dawn(?:-[2-5])?|mr-skeleton)\.html$/.test(window.location.pathname);
  const nativePadProfile = /\/games\/(dungeon|ironhorse|powder)\//.test(window.location.pathname) || nativeMagixPadProfile;
  // Keep gameplay steering aligned with the physical stick in every shared-bridge game.
  // Menu navigation and gameplay now use the same natural left/right direction.
  // Games with native pollers retain their own explicitly tested mappings.
  const horizontalAxis = pad => pad.axes?.[0] || 0;
  const pointerHoldProfile = window.location.pathname.includes('/games/golf/');
  const mouseHoldProfile = window.location.pathname.includes('/games/skyhook/');
  let pointerHeld = false;
  const focusStyle = document.createElement('style');
  focusStyle.textContent = '[data-qwen4-gamepad-focus="true"]{outline:3px solid #7dd3fc!important;outline-offset:3px!important;box-shadow:0 0 0 4px rgba(14,165,233,.28)!important;}';
  (document.head || document.documentElement).appendChild(focusStyle);

  // Every game gets a persistent route back to the catalog. Keep it small so it does not
  // cover gameplay HUD; it is added to the focus order whenever a menu/dialog is active.
  const isGamePage = /\/(?:games\/[^/]+\/?|magix\/[^/]+\.html)$/.test(window.location.pathname);
  let catalogLink = null;
  if (isGamePage && document.body) {
    catalogLink = document.createElement('a');
    catalogLink.id = 'qwen4-catalog-link';
    catalogLink.href = /\/magix\/[^/]+\.html$/.test(window.location.pathname) ? '../index.html' : '../../index.html';
    catalogLink.textContent = '← CATALOG';
    catalogLink.setAttribute('aria-label', 'Return to game catalog');
    catalogLink.hidden = true;
    catalogLink.setAttribute('aria-hidden', 'true');
    catalogLink.style.cssText = 'display:none;position:fixed;top:10px;right:12px;z-index:2147483000;padding:7px 11px;border:1px solid rgba(255,255,255,.35);border-radius:8px;background:rgba(8,12,20,.82);color:#fff;font:700 11px/1.2 system-ui,sans-serif;letter-spacing:.08em;text-decoration:none;backdrop-filter:blur(8px);';
    document.body.appendChild(catalogLink);
  }

  function visible(el) {
    if (!el || !el.isConnected || el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }
  function getUiControls(time, force = false) {
    if (!force && time - lastUiScan < 120) return cachedUiControls;
    lastUiScan = time;
    const roots = Array.from(document.querySelectorAll(UI_SELECTOR)).filter(visible);
    const controls = [];
    for (const root of roots) {
      const candidates = [];
      if (root.matches(CONTROL_SELECTOR) || getComputedStyle(root).cursor === 'pointer') candidates.push(root);
      candidates.push(...root.querySelectorAll(CONTROL_SELECTOR));
      // Many games create menu cards with el.onclick / addEventListener instead of a
      // semantic button. CSS pointer cursors are the common, stable signal for those.
      // Ignore descendants of an already clickable parent (e.g. the image and title
      // inside one catalog anchor) so each card gets exactly one focus stop.
      for (const el of root.querySelectorAll('*')) {
        let parent = el.parentElement, nested = false;
        while (parent && parent !== root) {
          if (parent.matches(CONTROL_SELECTOR) || getComputedStyle(parent).cursor === 'pointer') {
            nested = true; break;
          }
          parent = parent.parentElement;
        }
        if (!nested && (el.matches('.card, .lv, .mission, .choice, .option, [data-level], [data-action]') ||
            getComputedStyle(el).cursor === 'pointer')) candidates.push(el);
      }
      for (const el of candidates) {
        if (visible(el) && !el.closest('[data-gamepad-ignore]') && !controls.includes(el)) controls.push(el);
      }
    }
    if (controls.length && catalogLink && visible(catalogLink) && !controls.includes(catalogLink)) {
      controls.push(catalogLink);
    }
    // Some compact games place their active screen directly in a semantic section.
    if (!controls.length) {
      for (const root of document.querySelectorAll('section[aria-label], article[aria-label]')) {
        if (!visible(root)) continue;
        for (const el of root.querySelectorAll(CONTROL_SELECTOR)) {
          if (visible(el) && !controls.includes(el)) controls.push(el);
        }
      }
    }
    cachedUiControls = controls;
    return controls;
  }
  function focusControl(el) {
    if (!el) return;
    document.querySelectorAll('[data-qwen4-gamepad-focus="true"]').forEach(node => node.removeAttribute('data-qwen4-gamepad-focus'));
    if (!el.matches('button, a[href], input, select, textarea, [tabindex]')) el.setAttribute('tabindex', '-1');
    el.setAttribute('data-qwen4-gamepad-focus', 'true');
    if (typeof el.focus === 'function') {
      try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
    }
  }
  function ensureUiFocus(controls) {
    if (!controls.length) return;
    if (!controls.includes(document.activeElement)) focusControl(controls[0]);
  }
  function moveUiFocus(controls, dx, dy) {
    if (!controls.length) return;
    ensureUiFocus(controls);
    const current = document.activeElement;
    const from = current && current.getBoundingClientRect ? current.getBoundingClientRect() : controls[0].getBoundingClientRect();
    const cx = from.left + from.width / 2;
    const cy = from.top + from.height / 2;
    let best = null;
    let bestScore = Infinity;
    for (const el of controls) {
      if (el === current) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const primary = dx ? (x - cx) * dx : (y - cy) * dy;
      if (primary <= 3) continue;
      const secondary = dx ? Math.abs(y - cy) : Math.abs(x - cx);
      const score = primary + secondary * 2.2;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (!best) {
      // Wrap to the opposite edge when there is no control in the requested direction.
      bestScore = -Infinity;
      for (const el of controls) {
        if (el === current) continue;
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const primary = dx ? (x - cx) * dx : (y - cy) * dy;
        const secondary = dx ? Math.abs(y - cy) : Math.abs(x - cx);
        const score = primary - secondary * 2.2;
        if (score > bestScore) { bestScore = score; best = el; }
      }
    }
    focusControl(best);
  }
  function directionState(pad) {
    const dirs = new Set();
    const pressed = i => isPressed(pad.buttons?.[i]);
    if (pressed(12)) dirs.add('up');
    if (pressed(13)) dirs.add('down');
    if (pressed(14)) dirs.add('left');
    if (pressed(15)) dirs.add('right');
    // Menu navigation always follows the physical stick direction. Game-specific
    // steering inversion is applied only to gameplay keyboard mapping below.
    const x = pad.axes?.[0] || 0;
    const y = pad.axes?.[1] || 0;
    if (x < -AXIS_ON) dirs.add('left');
    if (x > AXIS_ON) dirs.add('right');
    if (y < -AXIS_ON) dirs.add('up');
    if (y > AXIS_ON) dirs.add('down');
    return dirs;
  }

  function applyPad(pad, dt, time, initialPress = false) {
    const now = snapshot(pad);
    const freshInitialButtons = initialPress ? new Set(initialButtons) : null;
    if (initialPress) initialButtons.clear();
    // Do not turn every held button into a fresh press when selecting a controller.
    // Only the button(s) that actually caused selection are considered newly pressed.
    const old = initialPress
      ? now.map((down, i) => !!down && !freshInitialButtons.has(i))
      : (previous.get(pad.index) || []);
    const justPressed = index => !!now[index] && !old[index];
    const next = new Set();
    const directions = directionState(pad);
    const controls = getUiControls(time, justPressed(0) || justPressed(8) || justPressed(9) || directions.size > 0);
    const explicitUiMode = typeof window.__QWEN4_GAMEPAD_UI_ACTIVE__ === 'function'
      ? !!window.__QWEN4_GAMEPAD_UI_ACTIVE__() : null;
    const automaticUiMode = explicitUiMode === null ? controls.length > 0 : explicitUiMode;
    // Xbox View/Select (button 8) is a dedicated focus-mode toggle. This lets
    // players open an in-game options panel when needed, then return the stick
    // and face buttons to gameplay without the panel stealing input.
    if (explicitUiMode === true) {
      // Explicit game screens (launch, pause, win/lose) always retain normal UI control.
      uiModeOverride = null;
    } else if (justPressed(8)) {
      uiModeOverride = !(uiModeOverride === null ? automaticUiMode : uiModeOverride);
    }
    const uiMode = explicitUiMode === true
      ? true
      : (uiModeOverride === null ? automaticUiMode : uiModeOverride);
    if (!uiMode && document.activeElement?.hasAttribute?.('data-qwen4-gamepad-focus')) {
      document.activeElement.removeAttribute('data-qwen4-gamepad-focus');
      if (typeof document.activeElement.blur === 'function') document.activeElement.blur();
    }

    // Keep the catalog escape hatch on menus and result/pause screens only.
    // The same UI-mode decision drives controller focus, so HUD/gameplay never
    // gets a persistent navigation button over the playfield.
    if (catalogLink) {
      catalogLink.hidden = !uiMode;
      catalogLink.style.display = uiMode ? 'block' : 'none';
      catalogLink.setAttribute('aria-hidden', uiMode ? 'false' : 'true');
    }

    if (uiMode) {
      ensureUiFocus(controls);
      for (const dir of directions) {
        if (dir === 'up' && !uiDirections.has(dir)) moveUiFocus(controls, 0, -1);
        if (dir === 'down' && !uiDirections.has(dir)) moveUiFocus(controls, 0, 1);
        if (dir === 'left' && !uiDirections.has(dir)) moveUiFocus(controls, -1, 0);
        if (dir === 'right' && !uiDirections.has(dir)) moveUiFocus(controls, 1, 0);
      }
      if (justPressed(0) || justPressed(9)) {
        const target = controls.includes(document.activeElement) ? document.activeElement : controls[0];
        if (target && typeof target.click === 'function') target.click();
        if (justPressed(0)) uiConsumedButtons.add(0);
        if (justPressed(9)) uiConsumedButtons.add(9);
      }
      for (const dir of directions) {
        const code = ({up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'})[dir];
        uiConsumedKeys.add(code);
        uiConsumedKeys.add(({ArrowUp:'KeyW',ArrowDown:'KeyS',ArrowLeft:'KeyA',ArrowRight:'KeyD'})[code]);
      }
    }
    uiDirections.clear();
    for (const dir of directions) uiDirections.add(dir);

    // Dungeon, Ironhorse and Powder have native Gamepad API input paths.
    // Their pollers use the same selected controller; avoid sending duplicate or
    // conflicting keyboard actions while their gameplay is active. UI navigation
    // above remains handled by this shared bridge.
    if (nativePadProfile && !uiMode) {
      reconcile(new Set());
      previous.set(pad.index, now);
      previousAxes.set(pad.index, Array.from(pad.axes || []));
      return;
    }

    const chordMaps = [
      [4, ['Digit1','Digit2','Digit3','Digit4']],
      [5, ['Digit5','Digit6','Digit7','Digit8']],
      [6, ['KeyJ','KeyZ','KeyB','KeyI']],
      [7, ['KeyO','KeyK','KeyL','KeyC']],
      [10, ['KeyU','KeyX','KeyP','KeyM']],
      [11, ['KeyG','KeyF','KeyV','KeyC']]
    ];
    const chordedFaces = new Set();
    const usedModifiers = new Set();
    if (!uiMode) {
      for (const [modifier, keys] of chordMaps) {
        if (!now[modifier]) continue;
        for (let face = 0; face < 4; face++) {
          if (!now[face]) continue;
          next.add(keys[face]);
          chordedFaces.add(face);
          usedModifiers.add(modifier);
          uiConsumedButtons.add(face);
          uiConsumedButtons.add(modifier);
        }
      }
    }
    for (const [index, code] of buttonKeys) {
      const down = !!now[index];
      if (!down) uiConsumedButtons.delete(index);
      // B is a UI cancel/back button only. Never translate it to Escape during gameplay,
      // because several games bind Escape to pause. Start (index 9) is the pause button.
      // Select (index 8) is reserved for toggling in-game menu focus; never emit Tab.
      if (index === 8 || (uiMode && (index === 0 || index === 9)) || (!uiMode && index === 1)) continue;
      if (uiConsumedButtons.has(index) || chordedFaces.has(index) || usedModifiers.has(index)) continue;
      if (down) {
        next.add(code);
        if (index === 9 && !uiMode) next.add('KeyP');
      }
    }
    for (const [index, code] of dpad) {
      const down = !!now[index];
      if (uiMode || (uiConsumedKeys.has(code))) continue;
      if (down) next.add(code);
    }
    // Mirror left stick to both keyboard layouts used throughout the game collection.
    const axes = pad.axes || [];
    const x = horizontalAxis(pad), y = axes[1] || 0;
    const axisKey = pad.index + ':0';
    const oldX = axisLatch.get(axisKey) || 0;
    const axisX = x < -AXIS_ON ? -1 : x > AXIS_ON ? 1 : Math.abs(x) < AXIS_OFF ? 0 : oldX;
    const axisKeyY = pad.index + ':1';
    const oldY = axisLatch.get(axisKeyY) || 0;
    const axisY = y < -AXIS_ON ? -1 : y > AXIS_ON ? 1 : Math.abs(y) < AXIS_OFF ? 0 : oldY;
    axisLatch.set(axisKey, axisX);
    axisLatch.set(axisKeyY, axisY);
    if (!uiMode) {
      if (axisX < 0 && !uiConsumedKeys.has('ArrowLeft')) { next.add('ArrowLeft'); next.add('KeyA'); }
      if (axisX > 0 && !uiConsumedKeys.has('ArrowRight')) { next.add('ArrowRight'); next.add('KeyD'); }
      if (axisY < 0 && !uiConsumedKeys.has('ArrowUp')) { next.add('ArrowUp'); next.add('KeyW'); }
      if (axisY > 0 && !uiConsumedKeys.has('ArrowDown')) { next.add('ArrowDown'); next.add('KeyS'); }
    }
    // Prevent a held menu direction from becoming a movement command after a screen transition.
    for (const code of Array.from(uiConsumedKeys)) {
      const stillDown = code.startsWith('Arrow')
        ? (code === 'ArrowUp' ? directions.has('up') : code === 'ArrowDown' ? directions.has('down') : code === 'ArrowLeft' ? directions.has('left') : directions.has('right'))
        : (code === 'KeyW' ? directions.has('up') : code === 'KeyS' ? directions.has('down') : code === 'KeyA' ? directions.has('left') : directions.has('right'));
      if (!stillDown) uiConsumedKeys.delete(code);
    }
    reconcile(next);
    previous.set(pad.index, now);
    previousAxes.set(pad.index, Array.from(pad.axes || []));
    movePointer(pad, dt);
    if (pointerHoldProfile || mouseHoldProfile) {
      const wantPointerHold = !uiMode && isPressed(pad.buttons[7]);
      if (wantPointerHold !== pointerHeld) {
        dispatchHoldEvent(pointerHoldProfile ? (wantPointerHold ? 'pointerdown' : 'pointerup') : (wantPointerHold ? 'mousedown' : 'mouseup'));
        pointerHeld = wantPointerHold;
      }
    }
  }
  const uiDirections = new Set();
  function padsNow() { return Array.from(navigator.getGamepads() || []).filter(Boolean); }

  function frame(time) {
    const dt = lastTime ? Math.min(time - lastTime, 50) : 16;
    lastTime = time;
    const pads = padsNow();
    if (activeIndex === null) {
      const winner = findFirstInput(pads);
      if (winner) {
        activeIndex = winner.index;
        activeId = winner.id || 'Unknown controller';
        console.info('[Gamepad] Selected first controller to receive a button press:', activeId, activeIndex);
        window.dispatchEvent(new CustomEvent('qwen4gamepadconnected', {
          detail: { index: activeIndex, id: activeId, mapping: winner.mapping || '' }
        }));
        applyPad(winner, dt, time, true);
      }
    } else {
      const active = pads.find(pad => pad.index === activeIndex);
      if (!active) {
        const old = { index: activeIndex, id: activeId };
        releaseAll();
        activeIndex = null;
        activeId = '';
        uiModeOverride = null;
        uiDirections.clear();
        uiConsumedButtons.clear();
        uiConsumedKeys.clear();
        window.dispatchEvent(new CustomEvent('qwen4gamepaddisconnected', { detail: old }));
      } else {
        // Keep non-active snapshots current so a held button cannot steal focus later.
        for (const pad of pads) if (pad.index !== activeIndex) {
          previous.set(pad.index, snapshot(pad));
          previousAxes.set(pad.index, Array.from(pad.axes || []));
        }
        applyPad(active, dt, time);
      }
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener('gamepaddisconnected', event => {
    previous.delete(event.gamepad.index);
    previousAxes.delete(event.gamepad.index);
    if (activeIndex === event.gamepad.index) {
      const old = { index: activeIndex, id: activeId };
      releaseAll();
      activeIndex = null;
      activeId = '';
      uiModeOverride = null;
      uiDirections.clear();
      uiConsumedButtons.clear();
      uiConsumedKeys.clear();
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
