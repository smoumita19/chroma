export const STYLES = `
:host { all: initial !important; position: fixed !important; inset: 0 !important; display: block !important;
  width: 100% !important; height: 100% !important; border: 0 !important; padding: 0 !important; margin: 0 !important;
  background: none !important; overflow: visible !important; pointer-events: none !important; z-index: 2147483647 !important; }
* { box-sizing: border-box; }
.box { position: fixed; border: 2px solid #2457c5; border-radius: 4px; box-shadow: 0 0 0 1px #fff; }
.box--selected { border-width: 3px; }
.box span { position: absolute; left: -3px; bottom: 100%; max-width: 260px; padding: 3px 8px; overflow: hidden; border-radius: 6px;
  background: #2457c5; color: #fff; font: 500 12px/1.4 system-ui, sans-serif; text-overflow: ellipsis; white-space: nowrap; }
.box span.below { top: 100%; bottom: auto; }
.panel { position: fixed; right: 16px; bottom: 16px; width: 336px; max-height: calc(100vh - 32px); overflow: auto; padding: 16px; border: 1px solid #d9dce1; border-radius: 14px;
  background: #fff; color: #17191d; box-shadow: 0 12px 40px rgb(0 0 0 / .22); font: 400 13px/1.45 system-ui, sans-serif; pointer-events: auto; }
.panel.left { right: auto; left: 16px; }
h2 { margin: 0; font-size: 14px; font-weight: 600; }
p { margin: 4px 0 0; color: #5b616b; }
kbd { padding: 0 5px; border: 1px solid #d9dce1; border-radius: 4px; font: inherit; font-size: 12px; }
button, input { font: inherit; color: inherit; }
button { padding: 7px 11px; border: 1px solid #d9dce1; border-radius: 8px; background: #fff; font-weight: 500; cursor: pointer; }
button:hover:not(:disabled) { background: #f1f2f4; }
button:disabled { opacity: .5; cursor: default; }
button.primary { border-color: #17191d; background: #17191d; color: #fff; }
button.primary:hover:not(:disabled) { background: #33363d; }
button.clear { padding: 4px 8px; border-color: transparent; color: #5b616b; }
:focus-visible { outline: 2px solid #2457c5; outline-offset: 2px; }
.name { margin-top: 10px; overflow: hidden; color: #17191d; font-size: 15px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.row .grow { flex: 1; }
.scope { display: flex; margin-top: 10px; padding: 3px; border-radius: 10px; background: #f1f2f4; }
.scope button { flex: 1; padding: 5px; border: 0; border-radius: 7px; background: none; color: #5b616b; }
.scope button[aria-pressed=true] { background: #fff; color: #17191d; box-shadow: 0 0 0 1px #d9dce1; }
.field { display: grid; grid-template-columns: 30px 1fr 84px 52px; align-items: center; gap: 10px; margin-top: 8px; }
input[type=color] { width: 30px; height: 30px; padding: 0; overflow: hidden; border: 1px solid #5b616b; border-radius: 8px; background: none; cursor: pointer; }
input[type=color]::-webkit-color-swatch-wrapper { padding: 0; }
input[type=color]::-webkit-color-swatch { border: 0; }
input:disabled { opacity: .4; cursor: default; }
.hex { width: 100%; padding: 5px 8px; border: 1px solid #d9dce1; border-radius: 7px; background: #fff; }
.hex[aria-invalid=true] { border-color: #b3261e; }
.fields { margin-top: 12px; }
.warning { color: #b3261e; }
hr { margin: 14px 0 0; border: 0; border-top: 1px solid #d9dce1; }
[hidden] { display: none !important; }
`;
