  const LISTEN_STYLES = `
    .bp-listen-panel {
      --bpl-tint:#46669b; --accent:#85e4fa;
      position:absolute; inset:0; z-index:100; overflow:hidden; isolation:isolate;
      container-type:size; display:grid; place-items:center; pointer-events:none;
      color:#f8faff; font:14px/1.45 system-ui,sans-serif;
      background:radial-gradient(ellipse at 20% 0%,var(--bpl-tint),transparent 75%),#0a1021;
    }
    .bp-listen-panel .bpl-bg {
      position:absolute; inset:-8%; width:116%; height:116%; object-fit:cover;
      filter:blur(34px); opacity:.32; z-index:-2;
    }
    .bp-listen-panel::before {
      content:""; position:absolute; inset:0; z-index:-1;
      background:linear-gradient(135deg,#0b102447,#0b1024b3);
    }
    .bp-listen-panel audio, .bp-listen-panel [hidden] {display:none!important}
    .bp-listen-panel * {box-sizing:border-box}
    .bp-listen-panel .bpl-card {
      width:min(620px,92%); max-height:calc(100% - 76px); margin-bottom:32px; overflow:auto;
      padding:22px 28px; border:1px solid #ffffff26; border-radius:26px;
      background:linear-gradient(130deg,#22283cde,#101629eb); box-shadow:0 16px 48px #0003;
      pointer-events:auto; color-scheme:dark; scrollbar-width:thin;
    }
    .bp-listen-panel :where(.bpl-top,.bpl-top span,.bpl-info,.bpl-seek,.bpl-controls>div,.bp-listen-sleep,button) {
      display:flex; align-items:center; gap:9px;
    }
    .bp-listen-panel .bpl-top span {margin-right:auto; font-weight:600; color:var(--accent)}
    .bp-listen-panel svg {width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
    .bp-listen-panel button, .bp-listen-panel select {
      cursor:pointer; color:#eef2fc; border:0; background:#ffffff0f; font:500 13px system-ui;
      padding:0 11px; height:32px; border-radius:16px; white-space:nowrap; justify-content:center;
    }
    .bp-listen-panel button:hover,.bp-listen-panel button[aria-pressed=true],.bp-listen-panel button.is-active {background:#76e6ff26;color:var(--accent)}
    .bp-listen-panel button:disabled {opacity:.4;cursor:default}
    .bp-listen-panel :focus-visible {outline:2px solid var(--accent);outline-offset:2px}
    .bp-listen-panel .bpl-info {gap:22px;margin:22px 0 18px}
    .bp-listen-panel .bpl-cover {
      width:142px;aspect-ratio:1;flex:none;display:grid;grid-template:100% / 100%;place-items:center;overflow:hidden;
      background:linear-gradient(145deg,#a85183,#444880 54%,#1f85a2);border-radius:17px;
    }
    .bp-listen-panel .bpl-cover svg {width:44%;height:44%}
    .bp-listen-panel .bpl-cover img {width:100%;height:100%;min-height:0;object-fit:cover}
    .bp-listen-panel .bpl-track {min-width:0;flex:1}
    .bp-listen-panel .bpl-track strong {
      color:white;font:650 20px/1.38 system-ui;overflow:hidden;display:-webkit-box;
      -webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere;
    }
    .bp-listen-panel .bpl-track span {display:block;margin-top:6px;color:#bbc6db;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .bp-listen-panel canvas {display:block;width:100%;height:38px;margin-top:14px}
    .bp-listen-panel .bpl-seek {font-size:12px;color:#d0d7e8;font-variant-numeric:tabular-nums}
    .bp-listen-panel input[type=range] {
      appearance:none; cursor:pointer; border:0; margin:0; padding:0; height:24px; min-width:0;
      background:linear-gradient(to right,var(--accent) var(--filled),#ffffff38 var(--filled)) center/100% 4px no-repeat;
      accent-color:var(--accent);
    }
    .bp-listen-panel input::-webkit-slider-thumb {appearance:none;width:12px;height:12px;border-radius:50%;background:white}
    .bp-listen-panel .bpl-seek input {flex:1}
    .bp-listen-panel .bpl-controls {display:grid;grid-template-columns:1fr auto 1fr;align-items:center;margin:10px 0 18px}
    .bp-listen-panel .bpl-controls input {width:76px}
    .bp-listen-panel .bpl-controls button {padding:0;width:34px;background:transparent}
    .bp-listen-panel .bpl-controls button:not([data-action=play]):hover {color:var(--accent)}
    .bp-listen-panel .bpl-controls [data-action=play] {background:#effbff;color:#161c31;border-radius:50%;width:50px;height:50px}
    .bp-listen-panel [data-action=play] svg {fill:currentColor;stroke-width:3}
    .bp-listen-panel select {justify-self:end}
    .bp-listen-panel option {background:#171d32}
    .bp-listen-panel .bp-listen-sleep {flex-wrap:wrap;border-top:1px solid #ffffff1a;padding-top:15px;color:#bdc7e1}
    .bp-listen-panel .bp-listen-sleep-status {font-size:12px;color:var(--accent);margin-left:auto}
    @container (max-height:510px), (max-width:580px) {
      .bp-listen-panel .bpl-card {padding:10px 16px;border-radius:18px;width:min(94%,550px);max-height:calc(100% - 54px)}
      .bp-listen-panel .bpl-info {margin:8px 0;gap:12px}
      .bp-listen-panel .bpl-cover {width:78px}
      .bp-listen-panel .bpl-track strong {font-size:16px;-webkit-line-clamp:1}
      .bp-listen-panel .bpl-track span {margin-top:1px;font-size:12px}
      .bp-listen-panel canvas {margin-top:4px;height:24px}
      .bp-listen-panel .bpl-controls {margin:3px 0 6px}
      .bp-listen-panel .bpl-controls [data-action=play] {width:38px;height:38px}
      .bp-listen-panel .bp-listen-sleep {gap:5px;padding-top:5px}
      .bp-listen-panel button,.bp-listen-panel select {font-size:12px;padding:0 7px;height:28px}
    }
    @container (max-width:430px) {
      .bp-listen-panel .bpl-controls input, .bp-listen-panel .bp-listen-sleep svg {display:none}
      .bp-listen-panel .bpl-controls>div {gap:2px}
    }
    @container (max-height:300px) {
      .bp-listen-panel .bpl-cover,.bp-listen-panel .bpl-track span {display:none}
      .bp-listen-panel .bpl-card {max-height:calc(100% - 36px)}
      .bp-listen-panel .bpl-info {margin:3px 0}
      .bp-listen-panel canvas {height:14px}
    }
    .bpx-player-video-area:has(> .bp-listen-panel) .bpx-player-control-wrap {z-index:101}
  `;
