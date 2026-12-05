export class InputController {
  constructor(world, callbacks) {
    this.world = world;
    this.cb = callbacks;

    this.keys = new Set();
    this.joyVec = { x: 0, z: 0 };
    this.joyActive = false;
    this.joyPointerId = null;

    this.actionBtnHeld = false;
    this.mouseActionHeld = false;
    this.pointerHover = null;
    this.lastMouseHoverTime = 0;
    this.isPainting = false;
    this.lastPaintedKey = null;
    this.paintToastShown = false;

    this.bindKeyboard();
    this.bindJoystick();
    this.bindActionButton();
    this.bindCameraControls();
    this.bindViewportPointer();
  }

  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      this.keys.add(k);

      if (e.repeat) return;
      if (k === 'b') this.cb.onToggleBuild();
      else if (k === 'u') this.cb.onToggleUpgrades();
      else if (k === 'j') this.cb.onToggleQuests();
      else if (k === 'n') this.cb.onStartNight();
      else if (k === 'r') this.cb.onStartRaid();
      else if (k === 'q') this.cb.onRotateCamera(-1);
      else if (k === 'e') this.cb.onRotateCamera(1);
      else if (k === '=' || k === '+') this.cb.onZoomCamera(-0.15);
      else if (k === '-') this.cb.onZoomCamera(0.15);
      else if (k === '1') this.cb.onSelectBuild('storehouse');
      else if (k === '2') this.cb.onSelectBuild('wall');
      else if (k === '3') this.cb.onSelectBuild('tower');
      else if (k === '4') this.cb.onSelectBuild('demolish');
      else if (k === 'shift') this.cb.onDash();
      else if (k === 'c' || k === 'k') this.cb.onBow();
      else if (k === 't') this.cb.onCycleSquad?.();
      else if (k === 'p') this.cb.onTogglePauseDay?.();
      else if (k === 'enter' || k === 'f') this.cb.onPlaceGhost();
      else if (k === 'escape') this.cb.onEscape();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.actionBtnHeld = false;
      this.mouseActionHeld = false;
      this.isPainting = false;
      this.lastPaintedKey = null;
      this.paintToastShown = false;
      this.resetJoystick();
    });
  }

  bindJoystick() {
    const zone = document.getElementById('joystick-zone');
    const knob = document.getElementById('joystick-knob');
    const maxR = 30;

    const updateFromClient = (clientX, clientY) => {
      const rect = zone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const mag = dist < 5 ? 0 : Math.min(1, dist / maxR);
      if (mag === 0) {
        this.joyVec.x = 0;
        this.joyVec.z = 0;
      } else {
        const len = Math.hypot(dx, dy) || 1;
        this.joyVec.x = (dx / len) * mag;
        this.joyVec.z = (dy / len) * mag;
      }
    };

    this.resetJoystick = () => {
      this.joyActive = false;
      this.joyPointerId = null;
      this.joyVec.x = 0;
      this.joyVec.z = 0;
      knob.style.transform = 'translate(0px, 0px)';
    };

    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.joyActive = true;
      this.joyPointerId = e.pointerId;
      zone.setPointerCapture?.(e.pointerId);
      updateFromClient(e.clientX, e.clientY);
    });

    zone.addEventListener('pointermove', (e) => {
      if (!this.joyActive || e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      updateFromClient(e.clientX, e.clientY);
    });

    zone.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.joyPointerId) this.resetJoystick();
    });
    zone.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.joyPointerId) this.resetJoystick();
    });
  }

  bindActionButton() {
    const btn = document.getElementById('btn-action');
    const release = () => {
      this.actionBtnHeld = false;
      btn.classList.remove('is-pressed');
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.actionBtnHeld = true;
      btn.classList.add('is-pressed');
      btn.setPointerCapture?.(e.pointerId);
    });
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
  }

  bindCameraControls() {
    const wire = (id, fn) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        fn();
      });
    };
    wire('btn-cam-left', () => this.cb.onRotateCamera(-1));
    wire('btn-cam-right', () => this.cb.onRotateCamera(1));
    wire('btn-cam-zoom-in', () => this.cb.onZoomCamera(-0.15));
    wire('btn-cam-zoom-out', () => this.cb.onZoomCamera(0.15));
    wire('btn-dash', () => this.cb.onDash());
    wire('btn-bow', () => this.cb.onBow());

    this.world.renderer.domElement.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.cb.onZoomCamera(e.deltaY > 0 ? 0.12 : -0.12);
      },
      { passive: false }
    );
  }

  bindViewportPointer() {
    const canvas = this.world.renderer.domElement;

    canvas.addEventListener('pointermove', (e) => {
      const cell = this.world.screenToGrid(e.clientX, e.clientY);
      if (cell) {
        this.pointerHover = cell;
        this.lastMouseHoverTime = performance.now();
        if (this.isPainting && this.cb.isBuildMode() && this.cb.isPaintableBuild?.()) {
          const key = `${cell.gx},${cell.gz}`;
          if (key !== this.lastPaintedKey) {
            this.lastPaintedKey = key;
            const placed = this.cb.onPlaceAt(cell.gx, cell.gz, {
              isDrag: true,
              silentFail: this.paintToastShown,
            });
            if (!placed && !this.cb.canAffordSelected?.()) {
              this.paintToastShown = true;
            }
          }
        }
      }
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) {
        e.preventDefault();
        if (this.cb.isBuildMode()) this.cb.onCancelBuild();
        else this.cb.onBow();
        return;
      }
      if (e.button !== 0) return;

      const cell = this.world.screenToGrid(e.clientX, e.clientY);
      if (this.cb.isBuildMode()) {
        if (cell) {
          this.pointerHover = cell;
          this.lastMouseHoverTime = performance.now();
          this.cb.onPlaceAt(cell.gx, cell.gz, { isDrag: false });
          if (this.cb.isPaintableBuild?.()) {
            this.isPainting = true;
            this.lastPaintedKey = `${cell.gx},${cell.gz}`;
            this.paintToastShown = false;
          }
        }
      } else if (cell && this.cb.onInspectCell?.(cell.gx, cell.gz)) {
        return;
      } else {
        this.cb.onClearInspect?.();
        this.mouseActionHeld = true;
      }
    });

    window.addEventListener('pointerup', () => {
      this.mouseActionHeld = false;
      this.isPainting = false;
      this.lastPaintedKey = null;
      this.paintToastShown = false;
    });

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.cb.onCancelBuild();
    });
  }

  getMoveVector() {
    let x = this.joyVec.x;
    let z = this.joyVec.z;

    if (this.keys.has('w') || this.keys.has('arrowup')) z -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) z += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;

    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  isActionHeld() {
    return this.keys.has(' ') || this.actionBtnHeld || this.mouseActionHeld;
  }

  getRecentHoverCell() {
    if (!this.pointerHover) return null;
    if (performance.now() - this.lastMouseHoverTime > 2500) return null;
    return this.pointerHover;
  }
}
