/* hero: StagePal on a tablet with a foot pedal.
   Until someone touches the pedal, a silent demo runs: beat lights, keys pressed, verse ↔ chorus.
   A press on the pedal stops the demo and plays the real StagePal drums (recorded from the app,
   92 BPM, pop groove, acoustic kit): 1 starts or ends with a fill, 2 verse, 3 chorus, 4 next song (stops).
   Section changes happen like in the app: a fill at the end of the bar, then the new part. */
import { pausable } from "/assets/ui/ui.js";
(() => {
  const root = document.querySelector(".lv"); if(!root) return;
  const $$ = s => [...root.querySelectorAll(s)];
  const keys = $$(".lv-k"), pads = $$(".lv-pk"), beats = $$(".lv-beats i"), secEl = root.querySelector(".lv-lcd__s");
  const names = (root.dataset.secs || "").split("|");
  const L = (k, l) => keys[k] && keys[k].querySelector('[data-l="' + l + '"]');
  const set = (el, cls, on) => el && el.classList.toggle(cls, on);
  let sec = 1, pend = 0, live = false;
  function lights(){
    set(L(0, "s"), "on", !live || playing);
    set(L(1, "s"), "on", sec === 1); set(L(1, "s"), "pend", pend === 1);
    set(L(2, "s"), "on", sec === 2); set(L(2, "s"), "pend", pend === 2);
    set(L(0, "h"), "pend", pend === 3);
    if(secEl) secEl.textContent = names[sec] || "";
  }
  function press(k){
    const p = pads[k], c = keys[k]; if(p) p.classList.add("down"); if(c) c.classList.add("hit");
    setTimeout(() => { if(p) p.classList.remove("down"); if(c) c.classList.remove("hit"); }, 230);
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- silent demo ---------- */
  const BEAT = 60000 / 92, plan = { length: 8 };
  let bar = 0, beat = -1, timer = 0, running = false, paused = false, startT = 0;
  function tick(){
    beat++;
    if(beat === 4){ beat = 0; bar = (bar + 1) % plan.length;
      if(bar === 4){ sec = 2; pend = 0; } if(bar === 0){ sec = 1; pend = 0; }
      lights(); }
    beats.forEach((b, i) => b.classList.toggle("on", i === beat));
    if(beat === 2 && bar === 3){ press(2); pend = 2; lights(); }   // pedal: chorus next
    if(beat === 2 && bar === 7){ press(1); pend = 1; lights(); }   // pedal: back to the verse
    timer = setTimeout(tick, BEAT);
  }
  function start(){ if(live || running || paused || document.hidden || reduced) return; running = true; timer = setTimeout(tick, 0); }
  function stop(){ running = false; clearTimeout(timer); }
  lights();
  if(!reduced) startT = setTimeout(() => { if(live) return; press(0); setTimeout(start, 260); }, document.documentElement.classList.contains("has-intro") ? 2700 : 1100);

  /* ---------- real drums ---------- */
  // positions (s) of each recorded bar in the sprite; 0 = first bar, 1-4 verse, 5 fill → chorus,
  // 6 chorus with crash, 7-10 chorus, 13 fill → verse, 14 verse after the fill, 19 fill → ending, 20 ending
  const SP = { B: 2.608696, bars: {"0": 0.8, "1": 3.4087, "2": 6.01739, "3": 8.62609, "4": 11.23478, "5": 13.84348, "6": 16.45217, "7": 19.06087, "8": 21.66957, "9": 24.27826, "10": 26.88696, "13": 34.71304, "14": 37.32174, "19": 41.28044, "20": 43.88913}, endLen: 6.409, onset: 0.79938, thr: 0.02 };
  const B = SP.B, PRE = 0.012, XF = 0.012, VERSE = [1, 2, 3, 4], CHORUS = [7, 8, 9, 10];
  const FILL = { 1: 13, 2: 5, 3: 19 };
  let ac = null, out = null, buf = null, loading = null, delta = 0;
  let playing = false, cur = null, loopI = 0, target = 0, raf = 0, lastBeat = -1;
  let bytes = null;
  const prefetch = () => bytes || (bytes = fetch("/audio/hero-drums.mp3?v=2").then(r => { if(!r.ok) throw 0; return r.arrayBuffer(); }).catch(e => { bytes = null; throw e; }));
  // the audio context is made and unlocked inside the tap itself (iPhone and Safari allow sound only there);
  // "playback" lets the drums sound even when the iPhone's ring/silent switch is on silent
  function unlock(){
    const AC = window.AudioContext || window.webkitAudioContext; if(!AC) return false;
    if(!ac){
      try{ if(navigator.audioSession) navigator.audioSession.type = "playback"; }catch(e){}
      ac = new AC(); out = ac.createGain(); out.gain.value = .75; out.connect(ac.destination);
    }
    if(ac.state !== "running"){ try{ ac.resume(); }catch(e){} }
    try{ const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, 22050); s.connect(ac.destination); s.start(0); }catch(e){}
    return true;
  }
  function load(){
    if(loading) return loading;
    loading = prefetch()
      .then(a => new Promise((ok, no) => { const p = ac.decodeAudioData(a, ok, no); if(p && p.then) p.then(ok, no); }))
      .then(b => {
        buf = b;
        // mp3 decoders may add a few ms of priming: find the first hit and shift every bar by the same amount
        const d = b.getChannelData(0), n = Math.min(d.length, b.sampleRate * 2); let i = 0;
        while(i < n && Math.abs(d[i]) <= SP.thr) i++;
        const x = i / b.sampleRate - SP.onset; delta = Math.abs(x) < .08 ? x : 0;
      });
    loading.catch(() => { loading = null; bytes = null; });
    return loading;
  }
  // recorded bar r, from `from` seconds into it, sounding at time `when` for `dur` seconds (short crossfades at both ends)
  function voice(r, when, from, dur){
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = buf; s.connect(g).connect(out);
    const at = Math.max(when - PRE, ac.currentTime + .005), lead = when - at;
    s.start(at, Math.max(0, SP.bars[r] + delta + from - lead), dur + lead + XF + .05);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, Math.max(at + .004, when));
    g.gain.setValueAtTime(1, when + dur); g.gain.linearRampToValueAtTime(0, when + dur + XF);
    return { s, g };
  }
  function playBar(r, t){ cur = { r, t, v: voice(r, t, 0, r === 20 ? SP.endLen : B) }; }
  const isFill = r => r === 5 || r === 13 || r === 19, INTO = { 1: 14, 2: 6, 3: 20 };
  function nextBar(){
    const t = cur.t + B;
    if(cur.r === 20){ finish(); return; }
    if(isFill(cur.r) && target){
      const r = INTO[target];
      if(target === 2){ sec = 2; loopI = 0; } else if(target === 1){ sec = 1; loopI = 0; }
      target = 0; pend = 0; playBar(r, t); lights(); return;
    }
    if(target){ playBar(FILL[target], t); return; }
    const L = sec === 2 ? CHORUS : VERSE;
    playBar(L[loopI % L.length], t); loopI++;
  }
  function request(k){            // k: 1 verse, 2 chorus, 3 ending
    if(!playing || !cur || cur.r === 20) return;
    if(target === 3) return;                                    // the ending wins
    if(k !== 3 && k === sec){ if(target){ target = 0; pend = 0; lights(); } return; }
    target = k; pend = k; lights();
    if(isFill(cur.r)) return;                                   // a fill is already on its way: it leads into the new target
    const half = cur.t + B / 2;
    if(ac.currentTime < half - .06){                            // still time: the fill takes the second half of this bar
      const old = cur.v.g.gain;
      old.cancelScheduledValues(half - XF); old.setValueAtTime(1, half - XF); old.linearRampToValueAtTime(0, half + XF);
      const r = FILL[k];
      cur = { r, t: cur.t, v: voice(r, half, B / 2, B / 2), next: cur.next };
    }
  }
  function loop(){
    if(!playing) return;
    const now = ac.currentTime;
    if(cur && now >= cur.t + B - .18 && !cur.next){ cur.next = true; nextBar(); }
    if(!playing || !cur) return;
    // beat lights follow the bar that is sounding now
    const T = now < cur.t ? cur.t - B : cur.t, b = Math.max(0, Math.floor((now - T) / (B / 4)));
    if(b !== lastBeat){ lastBeat = b; beats.forEach((e, i) => e.classList.toggle("on", i === b)); }
    raf = requestAnimationFrame(loop);
  }
  function begin(){
    playing = true; sec = 1; pend = 0; target = 0; loopI = 0; lastBeat = -1;
    root.classList.add("is-live");
    playBar(0, ac.currentTime + .08); lights();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
  function finish(){
    playing = false; cur = null; target = 0; pend = 0; cancelAnimationFrame(raf);
    root.classList.remove("is-live"); beats.forEach(e => e.classList.remove("on")); lights();
  }
  function halt(){                 // next song, pause or a hidden tab: stop softly now
    if(!playing || !ac) return finish();
    const g = out.gain, now = ac.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + .25);
    const v = cur && cur.v; setTimeout(() => { try{ v && v.s.stop(); }catch(e){} g.cancelScheduledValues(0); g.value = .75; }, 300);
    finish();
  }
  async function hit(k){
    press(k);
    if(!unlock()) return;
    if(!live){ live = true; stop(); clearTimeout(startT); sec = 1; pend = 0; beats.forEach(e => e.classList.remove("on")); lights(); }
    if(!buf) root.classList.add("is-loading");
    try{ await load(); }catch(e){ root.classList.remove("is-loading"); return; }
    root.classList.remove("is-loading");
    if(ac.state !== "running"){ try{ await ac.resume(); }catch(e){} }
    if(k === 0){ if(!playing) begin(); else request(3); }
    else if(k === 1) request(1);
    else if(k === 2){ if(!playing) return; request(2); }
    else if(k === 3) halt();
  }
  pads.forEach((p, k) => {
    p.addEventListener("pointerenter", () => { prefetch().catch(() => {}); }, { once: true });
    p.addEventListener("click", () => hit(k));
  });
  document.addEventListener("visibilitychange", () => { if(document.hidden){ stop(); halt(); } else start(); });
  pausable(root, { pause(){ paused = true; stop(); halt(); }, resume(){ paused = false; start(); } });
})();
