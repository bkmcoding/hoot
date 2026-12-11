/**
 * Overlay for the Hoot demo recording.
 *
 * The opener uses the app's own rendered brand markup. record-data-demo.mjs
 * copies .hoot-brand into .demo-lockup, so the quill and wordmark are exact.
 * The opener grows the lockup in the center, then places it on the seven-table
 * card's lockup. The app stays hidden until the card fades away.
 */
export const demoCss = `
  html { background: #f5efe3; }
  body {
    background: #f5efe3 !important;
  }
  body.demo-intro-active #root { visibility: hidden; }
  .hoot-shell {
    min-height: 0 !important;
    height: 100dvh !important;
  }
  .hoot-rail { height: 100% !important; }
  .hoot-paper-surface { min-height: 0 !important; }
  .hoot-toast-region { bottom: 16px !important; }
  .hoot-dialog-backdrop,
  .hoot-drawer-backdrop { bottom: 0 !important; }
  .hoot-dialog { max-height: calc(100dvh - 20px) !important; }
  .hoot-catalog-drawer { height: 100% !important; }

  #demo-root { pointer-events: none; }
  #demo-root * { box-sizing: border-box; }

  /* ---------------------------------------------------------------- */
  /* opener: the quill falls into a large centered lockup, then the    */
  /* lockup moves to the seven-table card                              */
  /* ---------------------------------------------------------------- */
  #demo-open {
    position: fixed;
    inset: 0;
    z-index: 600;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #f5efe3;
    opacity: 0;
    visibility: hidden;
    transition: opacity 560ms ease, visibility 0s linear 560ms;
  }
  #demo-open.is-on {
    opacity: 1;
    visibility: visible;
    transition: opacity 560ms ease, visibility 0s;
  }
  #demo-open.is-leaving { opacity: 0; }

  #demo-open .demo-open-lockup {
    display: inline-flex;
    align-items: center;
    gap: 20px;
    transform-origin: top left;
  }
  #demo-open .demo-open-lockup .hoot-brand-mark { width: 112px; height: 112px; }
  #demo-open .demo-open-lockup .hoot-brand-word { height: 86px; width: auto; }
  #demo-open.is-on .demo-open-lockup .hoot-brand-mark {
    animation: demoLeafFall 1900ms cubic-bezier(.18,.72,.24,1) both;
  }
  #demo-open.is-on .demo-open-lockup .hoot-brand-word {
    animation: demoWordWipe 620ms cubic-bezier(.3,.7,.2,1) 1850ms both;
  }
  #demo-open.is-on .demo-open-lockup .hoot-brand-word circle {
    animation: demoDotIn 300ms ease 2440ms both;
  }
  #demo-open.is-placing .demo-open-lockup {
    animation: demoLogoPlace 1000ms cubic-bezier(.4,0,.2,1) forwards;
  }
  @keyframes demoLeafFall {
    0% {
      transform: translate3d(-52px, -56vh, 0) rotate(-26deg) scale(1.9);
      opacity: 0;
    }
    8% { opacity: 1; }
    35% {
      transform: translate3d(22px, -20vh, 0) rotate(12deg) scale(1.48);
    }
    62% {
      transform: translate3d(-4px, -4vh, 0) rotate(-5deg) scale(1.1);
    }
    82% {
      transform: translate3d(0, 0, 0) rotate(2deg) scale(1.02);
    }
    100% {
      transform: none;
      opacity: 1;
    }
  }
  @keyframes demoLogoPlace {
    0% { transform: translate(0, 0) scale(1); }
    100% {
      transform: translate(var(--shift-x), var(--shift-y)) scale(var(--shift-scale));
    }
  }
  @keyframes demoWordWipe {
    from { clip-path: inset(0 100% 0 0); }
    to { clip-path: inset(0 0 0 0); }
  }
  @keyframes demoDotIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    #demo-open.is-on .demo-open-lockup .hoot-brand-mark,
    #demo-open.is-on .demo-open-lockup .hoot-brand-word,
    #demo-open.is-on .demo-open-lockup .hoot-brand-word circle,
    #demo-open.is-placing .demo-open-lockup {
      animation-duration: 1ms;
      animation-delay: 0ms;
    }
  }

  /* ---------------------------------------------------------------- */
  /* cards                                                            */
  /* ---------------------------------------------------------------- */
  #demo-erd,
  #demo-db {
    position: fixed;
    inset: 0;
    z-index: 500;
    padding: 64px 96px 56px;
    background: #f5efe3;
    font-family: "IBM Plex Sans", "Segoe UI", sans-serif;
    color: #232019;
    opacity: 0;
    visibility: hidden;
    transition: opacity 500ms ease, visibility 0s linear 500ms;
  }
  #demo-erd.is-on,
  #demo-db.is-on {
    opacity: 1;
    visibility: visible;
    transition: opacity 500ms ease, visibility 0s;
  }
  #demo-erd.is-leaving { opacity: 0; }
  /* The closing card replaces the app. A crossfade would show two layouts. */
  #demo-db,
  #demo-db.is-on { transition: none; }

  .demo-card { height: 100%; display: flex; flex-direction: column; }
  .demo-lockup {
    display: inline-flex;
    align-items: center;
    /* The ERD card is a column flex container. Without this, the lockup
       stretches to the card width and the opener handoff scale is wrong. */
    align-self: flex-start;
    gap: var(--space-2);
    color: var(--ink-primary);
  }
  .demo-lockup .hoot-brand-mark { width: 44px; height: 44px; }
  .demo-lockup .hoot-brand-word { height: 34px; width: auto; }
  .demo-card-title {
    margin: 0;
    font-size: 48px;
    line-height: 1.05;
    font-weight: 600;
    letter-spacing: -0.038em;
  }

  /* ERD */
  .demo-erd-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 38px;
    min-height: 0;
  }
  .demo-erd-canvas {
    position: relative;
    width: 1040px;
    height: 320px;
    max-width: 100%;
  }
  .demo-erd-links {
    position: absolute;
    left: 0;
    top: 0;
    width: 1040px;
    height: 320px;
    overflow: visible;
    opacity: 0;
  }
  .demo-erd-links path {
    fill: none;
    stroke: #c3b49a;
    stroke-width: 1.5;
  }
  .demo-erd-box {
    position: absolute;
    display: flex;
    flex-direction: column;
    padding: 10px 12px;
    border: 1px solid #ded2be;
    border-radius: 6px;
    background: #fffaf1;
    opacity: 0;
    transform: translateY(6px);
  }
  .demo-erd-box-name {
    font-size: 13px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: #232019;
  }
  .demo-erd-box-fields {
    margin-top: 6px;
    display: grid;
    gap: 1px;
    font-size: 10.5px;
    line-height: 1.5;
    color: #5f5749;
  }
  .demo-erd-row {
    display: flex;
    align-items: baseline;
    gap: 5px;
    white-space: nowrap;
  }
  .demo-erd-row em { font-style: normal; color: #8a7f6d; }
  .demo-erd-key {
    flex: 0 0 auto;
    padding: 1px 3px;
    border: 1px solid #cdbfa7;
    border-radius: 3px;
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 8px;
    line-height: 1.2;
    letter-spacing: .04em;
    color: #6a6152;
  }
  .demo-erd-key.is-pk { background: #2f3a2b; border-color: #2f3a2b; color: #f5efe3; }
  .demo-erd-key.is-fk { background: #f0e3cc; border-color: #d8c4a2; color: #7a4c08; }
  .demo-erd-key.is-ref { background: #f9f5ea; border-color: #cdbfa7; color: #6a6152; }
  .demo-erd-link-label {
    position: absolute;
    padding: 1px 4px;
    background: #f5efe3;
    font-size: 9px;
    letter-spacing: .05em;
    color: #7d7261;
    white-space: nowrap;
    opacity: 0;
  }
  #demo-erd.is-on .demo-erd-links { animation: demoFade 500ms ease 200ms both; }
  #demo-erd.is-on .demo-erd-box { animation: demoRiseIn 420ms cubic-bezier(.2,.7,.2,1) both; }
  #demo-erd.is-on .demo-erd-box[data-box="household"] { animation-delay: 450ms; }
  #demo-erd.is-on .demo-erd-box[data-box="products"] { animation-delay: 600ms; }
  #demo-erd.is-on .demo-erd-box[data-box="member"] { animation-delay: 740ms; }
  #demo-erd.is-on .demo-erd-box[data-box="preferences"] { animation-delay: 860ms; }
  #demo-erd.is-on .demo-erd-box[data-box="item"] { animation-delay: 980ms; }
  #demo-erd.is-on .demo-erd-box[data-box="purchase"] { animation-delay: 1120ms; }
  #demo-erd.is-on .demo-erd-box[data-box="plans"] { animation-delay: 1260ms; }
  #demo-erd.is-on .demo-erd-link-label { animation: demoRiseIn 380ms ease both; }
  #demo-erd.is-on .demo-erd-link-label[data-label="1"] { animation-delay: 820ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="2"] { animation-delay: 900ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="3"] { animation-delay: 1000ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="4"] { animation-delay: 1080ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="5"] { animation-delay: 1250ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="6"] { animation-delay: 1320ms; }
  #demo-erd.is-on .demo-erd-link-label[data-label="7"] { animation-delay: 850ms; }
  @keyframes demoFade { to { opacity: 1; } }
  @keyframes demoRiseIn {
    to { opacity: 1; transform: translateY(0); }
  }

  /* before / after */
  .demo-db-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 26px;
    min-height: 0;
  }
  .demo-db-note {
    margin: 0;
    max-width: 760px;
    font-size: 15px;
    line-height: 1.5;
    color: #5f5749;
  }
  .demo-db-table {
    width: 1040px;
    max-width: 100%;
  }
  .demo-db-head,
  .demo-db-row {
    display: grid;
    grid-template-columns: 1.45fr 1fr 1fr;
    gap: 32px;
    align-items: start;
  }
  .demo-db-head {
    padding: 0 0 10px;
    border-bottom: 1px solid #cbbda5;
    font-size: 10px;
    letter-spacing: .12em;
    text-transform: uppercase;
    color: #6a6152;
  }
  .demo-db-row {
    padding: 16px 0;
    border-bottom: 1px solid #e2d8c6;
  }
  .demo-db-row.is-count { padding: 13px 0; }
  .demo-db-row:last-child { border-bottom: 1px solid #cbbda5; }
  .demo-db-label {
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .demo-db-label code {
    display: block;
    margin-top: 5px;
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 10px;
    font-weight: 400;
    letter-spacing: 0;
    color: #6a6152;
  }
  .demo-db-cell {
    font-size: 15px;
    line-height: 1.4;
    color: #5f5749;
    font-variant-numeric: tabular-nums;
  }
  .demo-db-cell code {
    font-family: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
    font-size: 12px;
    color: #5f5749;
  }
  .demo-db-cell small {
    display: block;
    margin-top: 4px;
    font-size: 12px;
    color: #6a6152;
  }
  .demo-db-cell small b { font-weight: 500; color: #3f3a31; }
  .demo-db-row .demo-db-cell:last-child { color: #374731; }
  .demo-db-row .demo-db-cell:last-child code { color: #374731; }
  .demo-db-row.is-count .demo-db-label { font-weight: 500; color: #5f5749; }
  .demo-db-row.is-count .demo-db-cell { font-size: 18px; font-weight: 600; color: #232019; }
  .demo-db-row.is-count .demo-db-cell:last-child { color: #4e6247; }
  .demo-db-head,
  .demo-db-row {
    opacity: 0;
    transform: translateY(6px);
  }
  #demo-db.is-on .demo-db-head { animation: demoRiseIn 380ms ease 250ms both; }
  #demo-db.is-on .demo-db-row { animation: demoRiseIn 420ms cubic-bezier(.2,.7,.2,1) both; }
  #demo-db.is-on .demo-db-row:nth-child(2) { animation-delay: 450ms; }
  #demo-db.is-on .demo-db-row:nth-child(3) { animation-delay: 620ms; }
  #demo-db.is-on .demo-db-row:nth-child(4) { animation-delay: 790ms; }
  #demo-db.is-on .demo-db-row:nth-child(5) { animation-delay: 960ms; }

  /* reload */
  #demo-reload {
    position: fixed;
    inset: 0;
    z-index: 550;
    display: flex;
    align-items: flex-start;
    justify-content: flex-start;
    padding: 64px 96px;
    background: #f5efe3;
    opacity: 0;
    visibility: hidden;
    transition: opacity 300ms ease, visibility 0s linear 300ms;
  }
  #demo-reload.is-on {
    opacity: 1;
    visibility: visible;
    transition: opacity 300ms ease, visibility 0s;
  }
  .demo-reload-body {
    width: 360px;
    display: flex;
    flex-direction: column;
    gap: 18px;
    font-family: "IBM Plex Sans", "Segoe UI", sans-serif;
  }
  .demo-reload-brand {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 13px;
    letter-spacing: -0.005em;
    color: #5f5749;
  }
  .demo-reload-mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    color: #232019;
  }
  .demo-reload-mark .hoot-brand-mark { width: 40px; height: 40px; }
  .demo-reload-track {
    height: 2px;
    background: #e2d8c6;
    overflow: hidden;
  }
  .demo-reload-track span {
    display: block;
    width: 100%;
    height: 100%;
    background: #4e6247;
    transform: scaleX(0);
    transform-origin: left;
  }
  #demo-reload.is-on .demo-reload-track span {
    animation: demoReloadBar 1450ms cubic-bezier(.2,.7,.2,1) both;
  }
  @keyframes demoReloadBar {
    0% { transform: scaleX(0); }
    72% { transform: scaleX(.86); }
    100% { transform: scaleX(1); }
  }

  /* ---------------------------------------------------------------- */
  /* cursor                                                           */
  /* ---------------------------------------------------------------- */
  #demo-cursor {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 400;
    width: 24px;
    height: 27px;
    margin: -2px 0 0 -2px;
    opacity: 0;
    transition: opacity 300ms ease;
    will-change: transform;
    filter: drop-shadow(0 1px 2px rgba(35,32,25,.22));
  }
  #demo-cursor svg {
    display: block;
    width: 100%;
    height: 100%;
    transform-origin: 7px 5px;
    transition: transform 110ms ease;
  }
  #demo-cursor.is-down svg { transform: scale(.9); }

  #demo-ring {
    position: fixed;
    z-index: 380;
    border: 2px solid #4e6247;
    border-radius: 8px;
    box-shadow: 0 0 0 4px rgba(78,98,71,.10);
    opacity: 0;
    transition: opacity 220ms ease;
  }
  .demo-ripple {
    position: fixed;
    z-index: 390;
    width: 26px;
    height: 26px;
    border: 1px solid rgba(78,98,71,.6);
    border-radius: 50%;
    transform: translate(-50%, -50%) scale(.4);
    animation: demoRipple 680ms cubic-bezier(.2,.6,.2,1) forwards;
  }
  @keyframes demoRipple {
    0% { opacity: .9; transform: translate(-50%, -50%) scale(.35); }
    100% { opacity: 0; transform: translate(-50%, -50%) scale(2.6); }
  }
`;

export const overlayMarkup = `
  <div id="demo-open" aria-hidden="true">
    <div class="hoot-brand demo-open-lockup" id="demo-open-lockup"></div>
  </div>

  <div id="demo-erd" aria-hidden="true">
    <div class="demo-card">
      <div class="hoot-brand demo-lockup" data-lockup="erd"></div>
      <div class="demo-erd-body">
        <h2 class="demo-card-title">Seven tables.</h2>
        <div class="demo-erd-canvas">
          <svg class="demo-erd-links" viewBox="0 0 1040 320" aria-hidden="true">
            <path d="M300 155 L370 155" />
            <path d="M670 155 L740 155" stroke-dasharray="4 3" />
            <path d="M520 202 L520 216" stroke-dasharray="4 3" />
            <path d="M640 202 L762 216" stroke-dasharray="4 3" />
            <path d="M370 263 L300 263" />
            <path d="M150 202 L150 216" stroke-dasharray="4 3" />
            <path d="M520 94 L520 108" stroke-dasharray="4 3" />
          </svg>
          <div class="demo-erd-box" data-box="products" style="left:370px;top:0;width:300px;height:94px">
            <div class="demo-erd-box-name">Products</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>HouseholdId + Barcode</span></div>
              <div class="demo-erd-row"><span>name · brand · source</span></div>
              <div class="demo-erd-row"><span class="demo-erd-key is-ref">APP</span><span>shared or private</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="household" style="left:370px;top:108px;width:300px;height:94px">
            <div class="demo-erd-box-name">Households</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>Id</span></div>
              <div class="demo-erd-row"><span>name · revision</span></div>
              <div class="demo-erd-row"><span>adults · children</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="member" style="left:0;top:108px;width:300px;height:94px">
            <div class="demo-erd-box-name">HouseholdMembers</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>HouseholdId + Id</span></div>
              <div class="demo-erd-row"><span>name · role · allergens</span></div>
              <div class="demo-erd-row"><span class="demo-erd-key is-fk">FK</span><span>HouseholdId → Households</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="preferences" style="left:740px;top:108px;width:300px;height:94px">
            <div class="demo-erd-box-name">Preferences</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>HouseholdId</span></div>
              <div class="demo-erd-row"><span>aisleOrder[]</span></div>
              <div class="demo-erd-row"><span>outOfStockItemIds[]</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="item" style="left:370px;top:216px;width:300px;height:94px">
            <div class="demo-erd-box-name">Items</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>HouseholdId + Id</span></div>
              <div class="demo-erd-row"><span>name · category</span></div>
              <div class="demo-erd-row"><span>baselineDays · lastPrice</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="purchase" style="left:0;top:216px;width:300px;height:94px">
            <div class="demo-erd-box-name">Purchases</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>HouseholdId + Id</span></div>
              <div class="demo-erd-row"><span class="demo-erd-key is-fk">FK</span><span>ItemId → Items</span></div>
              <div class="demo-erd-row"><span>date · qty · price · IsDeleted</span></div>
            </div>
          </div>
          <div class="demo-erd-box" data-box="plans" style="left:740px;top:216px;width:300px;height:94px">
            <div class="demo-erd-box-name">Plans</div>
            <div class="demo-erd-box-fields">
              <div class="demo-erd-row"><span class="demo-erd-key is-pk">PK</span><span>HouseholdId + Id</span></div>
              <div class="demo-erd-row"><span>name · targetDate · store</span></div>
              <div class="demo-erd-row"><span>selectedItemIds[]</span></div>
            </div>
          </div>
          <span class="demo-erd-link-label" data-label="1" style="left:306px;top:138px">FK</span>
          <span class="demo-erd-link-label" data-label="2" style="left:678px;top:138px">API</span>
          <span class="demo-erd-link-label" data-label="3" style="left:526px;top:203px">API</span>
          <span class="demo-erd-link-label" data-label="4" style="left:690px;top:206px">API</span>
          <span class="demo-erd-link-label" data-label="5" style="left:306px;top:246px">FK</span>
          <span class="demo-erd-link-label" data-label="6" style="left:156px;top:203px">logs</span>
          <span class="demo-erd-link-label" data-label="7" style="left:528px;top:96px">private</span>
        </div>
      </div>
    </div>
  </div>

  <div id="demo-db" aria-hidden="true">
    <div class="demo-card">
      <div class="hoot-brand demo-lockup" data-lockup="db"></div>
      <div class="demo-db-body">
        <h2 class="demo-card-title">Before / After</h2>
        <p class="demo-db-note">One delete changes two rows. The rows stay in the table.</p>
        <div class="demo-db-table">
          <div class="demo-db-head">
            <span>Row</span>
            <span>Before</span>
            <span>After</span>
          </div>
          <div class="demo-db-row">
            <div class="demo-db-label">Items<code id="demo-db-item-id">—</code></div>
            <div class="demo-db-cell"><code>IsDeleted f</code><small>lastPrice <b id="demo-db-item-price-before">—</b></small></div>
            <div class="demo-db-cell"><code>IsDeleted t</code><small>lastPrice <b id="demo-db-item-price-after">—</b></small></div>
          </div>
          <div class="demo-db-row">
            <div class="demo-db-label">Purchases<code id="demo-db-purchase-id">—</code></div>
            <div class="demo-db-cell"><code>IsDeleted f</code><small id="demo-db-purchase-before">—</small></div>
            <div class="demo-db-cell"><code>IsDeleted t</code><small id="demo-db-purchase-after">—</small></div>
          </div>
          <div class="demo-db-row is-count">
            <div class="demo-db-label">Active items</div>
            <div class="demo-db-cell" id="demo-db-items-before">—</div>
            <div class="demo-db-cell" id="demo-db-items-after">—</div>
          </div>
          <div class="demo-db-row is-count">
            <div class="demo-db-label">Active purchases</div>
            <div class="demo-db-cell" id="demo-db-purchases-before">—</div>
            <div class="demo-db-cell" id="demo-db-purchases-after">—</div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div id="demo-reload" aria-hidden="true">
    <div class="demo-reload-body">
      <div class="demo-reload-brand">
        <span class="demo-reload-mark" id="demo-reload-mark"></span>
        <span>Reloading from PostgreSQL</span>
      </div>
      <div class="demo-reload-track"><span></span></div>
    </div>
  </div>

  <div id="demo-ring"></div>
  <div id="demo-cursor">
    <svg viewBox="0 0 24 27" fill="none" aria-hidden="true">
      <path d="M3 2.2V21.3L8.15 16.55L11.35 24.6L15.1 22.95L11.9 15.05L19.35 15.05L3 2.2Z" fill="#232019" stroke="#fffaf1" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>
  </div>
`;
