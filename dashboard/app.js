(function(){
  "use strict";
  const D = window.TOKEN_RADAR;
  if(!D){ document.body.innerHTML = "<p style='padding:40px'>data.js failed to load. Run <code>node main.ts</code> first.</p>"; return; }
  const rows = D.rows, meta = D.meta;
  const $ = (id)=>document.getElementById(id);
  const esc = (s)=>String(s).replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money = (x)=> x>=1e9 ? "$"+(x/1e9).toFixed(2)+"B" : x>=1e6 ? "$"+(x/1e6).toFixed(1)+"M" : x>=1e3 ? "$"+(x/1e3).toFixed(0)+"K" : "$"+x.toFixed(0);
  const pct = (x,d)=> (x*100).toFixed(d===undefined?1:d)+"%";
  const maxP5x = Math.max(...rows.map(r=>r.p_5x_30d));
  const maxExp = Math.max(...rows.map(r=>r.expected_value));

  // ---- header chips
  $("chips").innerHTML = [
    ["Ranked", "<b>"+rows.length+"</b> pre-token protocols"],
    ["Watchlist", "<b>"+meta.coverage.watchlist_total+"</b> ≥ $50M TVL — all covered"],
    ["Ranked TVL", "<b>"+money(meta.totals.ranked_tvl_usd)+"</b>"],
    ["Total implied", "<b>"+money(meta.totals.implied_value_usd)+"</b>"],
    ["Total expected", "<b>"+money(meta.totals.expected_value_usd)+"</b>"],
    ["Model fit", "log(mcap) = <b>"+meta.model.fit.intercept+" + "+meta.model.fit.slope+"·log(TVL)</b> · R² <b>"+meta.model.fit.r2+"</b> · n=<b>"+meta.model.fit.n_comps+"</b>"],
    ["Snapshot", "<b>"+esc(meta.snapshot.date)+"</b>"],
  ].map(([k,v])=>'<span class="chip">'+k+": "+v+"</span>").join("") +
(meta.snapshot.sealed
    ? '<span class="chip">Sealed snapshot — <b>'+esc(meta.snapshot.date)+'</b></span>'
    : '<span class="chip warn">Sample data — <b>not the sealed snapshot</b></span>');
  $("datanote").innerHTML = meta.snapshot.sealed
    ? "<b>Data provenance.</b> This board runs on the <b>sealed make.fun snapshot</b> (" +
      esc(meta.snapshot.date) + ", " + meta.snapshot.protocols + " protocols, fetched once from DefiLlama). " +
      "The snapshot is frozen: the same bytes feed every run of the program and the grade."
    : "<b>Data provenance.</b> This demo runs on the bundled <b>sample snapshot</b> (" +
      esc(meta.snapshot.date) + ", " + meta.snapshot.protocols + " protocols, illustrative figures in DefiLlama shape). " +
      "It is <b>not</b> the sealed make.fun snapshot of 2026-11-14. For the real entry, re-run " +
      "<code>node main.ts --input &lt;sealed-snapshot.json&gt;</code> — the model, board and dashboard are identical; only the numbers change.";
  $("fitlabel").textContent = "log(mcap) = " + meta.model.fit.intercept + " + " + meta.model.fit.slope + "·log(TVL), R² " + meta.model.fit.r2 + ".";

  // ---- top 5x
  const top5 = [...rows].sort((a,b)=>b.p_5x_30d-a.p_5x_30d).slice(0,5);
  $("top5x").innerHTML = top5.map(r=>
    '<div class="card" data-slug="'+esc(r.slug)+'"><div class="rk">#'+r.rank+' · '+esc(r.category)+'</div>'+
    '<div class="nm">'+esc(r.name)+'</div>'+
    '<div class="row"><span>Implied</span><b>'+money(r.implied_value)+'</b></div>'+
    '<div class="row"><span>Launch odds</span><b>'+pct(r.launch_odds)+'</b></div>'+
    '<div class="row"><span>P(5x · 30d)</span><span class="p5x">'+pct(r.p_5x_30d,2)+'</span></div></div>').join("");

  // ---- scatter (log-log)
  (function(){
    const W=640,H=340,pl=52,pr=14,pt=14,pb=34;
    const pts = D.charts.scatter, fit = D.charts.fit_line;
    const allX = pts.map(p=>p.tvl).concat(fit.map(p=>p.tvl), rows.slice(0,15).map(r=>r.tvl));
    const allY = pts.map(p=>p.mcap).concat(fit.map(p=>p.mcap), rows.slice(0,15).map(r=>r.implied_value));
    const x0=Math.log10(Math.min(...allX)*0.7), x1=Math.log10(Math.max(...allX)*1.4);
    const y0=Math.log10(Math.min(...allY)*0.7), y1=Math.log10(Math.max(...allY)*1.4);
    const X=(v)=>pl+(Math.log10(v)-x0)/(x1-x0)*(W-pl-pr);
    const Y=(v)=>H-pb-(Math.log10(v)-y0)/(y1-y0)*(H-pt-pb);
    const ticks=(lo,hi)=>{const t=[];for(let e=Math.ceil(lo);e<=Math.floor(hi);e++)t.push(e);return t;};
    let s='<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="TVL versus market cap, log-log">';
    ticks(x0,x1).forEach(e=>{const x=X(Math.pow(10,e));s+='<line x1="'+x+'" y1="'+pt+'" x2="'+x+'" y2="'+(H-pb)+'" stroke="#1e2a33"/><text x="'+x+'" y="'+(H-12)+'" text-anchor="middle">10^'+e+'</text>';});
    ticks(y0,y1).forEach(e=>{const y=Y(Math.pow(10,e));s+='<line x1="'+pl+'" y1="'+y+'" x2="'+(W-pr)+'" y2="'+y+'" stroke="#1e2a33"/><text x="'+(pl-6)+'" y="'+(y+3)+'" text-anchor="end">10^'+e+'</text>';});
    s+='<line x1="'+X(fit[0].tvl)+'" y1="'+Y(fit[0].mcap)+'" x2="'+X(fit[1].tvl)+'" y2="'+Y(fit[1].mcap)+'" stroke="#f5b301" stroke-dasharray="5 4" stroke-width="1.6"/>';
    pts.forEach(p=>{s+='<circle cx="'+X(p.tvl).toFixed(1)+'" cy="'+Y(p.mcap).toFixed(1)+'" r="3.2" fill="#2dd4a7" opacity="0.75"><title>'+esc(p.name)+' — TVL '+money(p.tvl)+', mcap '+money(p.mcap)+'</title></circle>';});
    rows.slice(0,15).forEach(r=>{s+='<rect x="'+(X(r.tvl)-4).toFixed(1)+'" y="'+(Y(r.implied_value)-4).toFixed(1)+'" width="8" height="8" fill="#f5b301" transform="rotate(45 '+X(r.tvl).toFixed(1)+' '+Y(r.implied_value).toFixed(1)+')"><title>'+esc(r.name)+' — TVL '+money(r.tvl)+', implied '+money(r.implied_value)+'</title></rect>';});
    s+='</svg>';
    $("scatter").innerHTML = s;
  })();

  // ---- category multiples
  (function(){
    const cats = D.charts.category_multiples.slice(0,12);
    const mx = Math.max(...cats.map(c=>c.multiple));
    $("catbars").innerHTML = cats.map(c=>
      '<div class="fbar"><span>'+esc(c.category)+' <span style="color:var(--muted)">(n='+c.n+')</span></span>'+
      '<span class="bar"><i style="width:'+(c.multiple/mx*100).toFixed(1)+'%"></i></span>'+
      '<span class="val">'+c.multiple.toFixed(3)+'×</span></div>').join("");
  })();

  // ---- filters / table
  const cats = [...new Set(rows.map(r=>r.category))].sort();
  const chains = [...new Set(rows.flatMap(r=>r.chains))].sort();
  $("cat").innerHTML += cats.map(c=>'<option>'+esc(c)+'</option>').join("");
  $("chain").innerHTML += chains.map(c=>'<option>'+esc(c)+'</option>').join("");

  let sortKey = "expected_value", sortDir = -1;
  function applyHash(){
    const h = new URLSearchParams(location.hash.slice(1));
    if(h.get("detail")){ openDetail(h.get("detail")); return; }
    $("detail").classList.remove("open");
    const f = h.get("filter");
    if(f){
      const [k,v] = f.split(":");
      if(k==="category") $("cat").value = decodeURIComponent(v||"");
      if(k==="chain") $("chain").value = decodeURIComponent(v||"");
    }
    if(h.get("sort")){ $("sort").value = h.get("sort"); sortKey = h.get("sort"); }
    render();
  }
  function filtered(){
    const q = $("q").value.trim().toLowerCase();
    return rows.filter(r=>{
      if($("watch").checked && !r.watchlist) return false;
      if($("cat").value && r.category!==$("cat").value) return false;
      if($("chain").value && !r.chains.includes($("chain").value)) return false;
      if(r.tvl < +$("minTvl").value) return false;
      if(q && !(r.name+" "+r.slug+" "+r.category).toLowerCase().includes(q)) return false;
      return true;
    }).sort((a,b)=>{
      const k = sortKey;
      const d = (typeof a[k]==="string" ? String(a[k]).localeCompare(String(b[k])) : a[k]-b[k]);
      return d*sortDir;
    });
  }
  function render(){
    const list = filtered();
    $("count").textContent = list.length+" of "+rows.length+" protocols · sorted by "+$("sort").selectedOptions[0].textContent.replace("Sort: ","");
    $("rows").innerHTML = list.map(r=>{
      const chg = r.tvl_change_7d;
      return '<tr data-slug="'+esc(r.slug)+'"><td class="num">'+r.rank+'</td>'+
      '<td><div class="nm">'+esc(r.name)+' '+(r.watchlist?'<span class="tag watch">WATCHLIST</span>':"")+'</div><div class="sl">'+esc(r.slug)+' · '+esc(r.chains.slice(0,3).join(", "))+(r.chains.length>3?" +"+(r.chains.length-3):"")+'</div></td>'+
      '<td>'+esc(r.category)+'</td>'+
      '<td class="num">'+money(r.tvl)+'</td>'+
      '<td class="num '+(chg==null?"":chg>=0?"up":"down")+'">'+(chg==null?"—":(chg>=0?"+":"")+chg.toFixed(1)+"%")+'</td>'+
      '<td class="num">'+money(r.implied_value)+'</td>'+
      '<td class="num"><b>'+money(r.expected_value)+'</b></td>'+
      '<td class="num">'+pct(r.launch_odds)+'</td>'+
      '<td class="num"><b style="color:var(--accent2)">'+pct(r.p_5x_30d,2)+'</b></td>'+
      '<td><span class="bar"><i style="width:'+Math.max(2,r.expected_value/maxExp*100).toFixed(1)+'%"></i></span></td></tr>';
    }).join("") || '<tr><td colspan="10" style="text-align:center;color:var(--muted)">No protocols match this filter.</td></tr>';
  }
  ["q","cat","chain","minTvl","watch"].forEach(id=>$(id).addEventListener("input",render));
  $("sort").addEventListener("change",()=>{ sortKey=$("sort").value; render(); });
  document.querySelectorAll("th[data-k]").forEach(th=>th.addEventListener("click",()=>{
    const k=th.dataset.k;
    if(k==="rank"){ sortKey="expected_value"; sortDir=-1; }
    else if(sortKey===k){ sortDir*=-1; } else { sortKey=k; sortDir = (k==="name"||k==="category")?1:-1; }
    $("sort").value = ["expected_value","p_5x_30d","implied_value","launch_odds","tvl"].includes(sortKey)?sortKey:"expected_value";
    render();
  }));
  document.addEventListener("click",(e)=>{
    const tr = e.target.closest("tr[data-slug],.card[data-slug]");
    if(tr) openDetail(tr.dataset.slug);
  });

  // ---- live comps
  $("live").innerHTML = D.live_token.map(p=>
    '<tr><td style="text-align:left"><b>'+esc(p.name)+'</b> <span class="sl">'+esc(p.symbol||"")+'</span></td><td style="text-align:left">'+esc(p.category)+'</td>'+
    '<td class="num">'+money(p.tvl)+'</td><td class="num">'+money(p.mcap)+'</td><td class="num">'+(p.mcap/p.tvl).toFixed(3)+'×</td></tr>').join("");
  $("livecount").textContent = D.live_token.length+" largest shown · "+D.meta.coverage.live_token+" live-token protocols in the snapshot.";

  // ---- detail
  function openDetail(slug){
    const r = rows.find(x=>x.slug===slug);
    if(!r) return;
    const b = r.breakdown;
    const fbar=(label,val,txt)=>'<div class="fbar"><span>'+label+'</span><span class="bar"><i style="width:'+Math.min(100,Math.max(2,val*100)).toFixed(1)+'%"></i></span><span class="val">'+txt+'</span></div>';
    $("sheet").innerHTML =
      '<button class="close" id="closeDetail">✕ Close</button>'+
      '<div class="eyebrow">Rank #'+r.rank+' · '+esc(r.category)+' · '+(r.watchlist?'<span class="tag watch">WATCHLIST</span> ':"")+'Listed '+esc(r.listed_at||"—")+' ('+r.age_days+' days ago)</div>'+
      '<h2>'+esc(r.name)+'</h2>'+
      '<div class="meta">'+esc(r.chains.join(" · "))+' · DefiLlama: defillama.com/protocol/'+esc(r.slug)+'</div>'+
      '<div class="grid2">'+
        '<div class="kv"><div class="k">Implied launch value</div><div class="v">'+money(r.implied_value)+'</div><div class="s">from the comps curve × factors below</div></div>'+
        '<div class="kv"><div class="k">Expected value</div><div class="v">'+money(r.expected_value)+'</div><div class="s">implied × launch odds</div></div>'+
        '<div class="kv"><div class="k">Launch odds</div><div class="v">'+pct(r.launch_odds)+'</div><div class="s">cohort rate, age '+r.age_days+'d × '+esc(r.category)+'</div></div>'+
        '<div class="kv"><div class="k">P(5x · 30d)</div><div class="v" style="color:var(--accent2)">'+pct(r.p_5x_30d,2)+'</div><div class="s">launch in 30d ('+pct(b.p_launch_30d,2)+') × 5x given launch ('+pct(b.p_5x_given_launch)+')</div></div>'+
        '<div class="kv"><div class="k">TVL</div><div class="v">'+money(r.tvl)+'</div><div class="s">7d '+(r.tvl_change_7d==null?"—":(r.tvl_change_7d>=0?"+":"")+r.tvl_change_7d.toFixed(1)+"%")+'</div></div>'+
        '<div class="kv"><div class="k">Radar score</div><div class="v">'+money(r.radar_score)+'</div><div class="s">rank #'+r.rank+' of '+rows.length+'</div></div>'+
      '</div>'+
      '<h2 style="margin-top:22px;font-size:16px">Model breakdown</h2>'+
      '<div class="kv" style="margin-bottom:8px"><div class="s">Curve value at this TVL: <b style="color:var(--text);font-family:var(--mono)">'+money(b.fit_value)+'</b> · category median mcap/TVL: <b style="color:var(--text);font-family:var(--mono)">'+(b.category_median_mcap_tvl==null?"—":b.category_median_mcap_tvl.toFixed(3)+"×")+'</b></div></div>'+
      fbar("Category adj.", (b.category_adj-0.4)/1.6, b.category_adj.toFixed(2)+"×")+
      fbar("Growth (7d)", b.growth_factor/1.6, b.growth_factor.toFixed(2)+"×")+
      fbar("Maturity", b.maturity_factor, b.maturity_factor.toFixed(2)+"×")+
      fbar("Chain breadth", (b.breadth_factor-0.9)/0.5, b.breadth_factor.toFixed(2)+"×")+
      '<h2 style="margin-top:22px;font-size:16px">Nearest comparables (live tokens)</h2>'+
      '<table class="farm"><thead><tr><th>Protocol</th><th>TVL</th><th>Market cap</th><th>mcap / TVL</th></tr></thead><tbody>'+
      r.comparables.map(c=>'<tr><td><b>'+esc(c.name)+'</b></td><td class="num">'+money(c.tvl)+'</td><td class="num">'+money(c.mcap)+'</td><td class="num">'+(c.mcap/c.tvl).toFixed(3)+'×</td></tr>').join("")+
      '</tbody></table>'+
      '<h2 style="margin-top:22px;font-size:16px">Farm plan — 6 steps</h2>'+
      '<table class="farm"><thead><tr><th>#</th><th>Step</th><th>Est. cost</th><th>Est. time</th><th>Risk</th></tr></thead><tbody>'+
      r.farm_plan.map(s=>'<tr><td class="num">'+s.step+'</td><td><b>'+esc(s.title)+'.</b> '+esc(s.action)+'</td><td class="num">'+(s.est_cost_usd?"~$"+s.est_cost_usd:"—")+'</td><td class="num">'+s.est_minutes+' min</td><td>'+esc(s.risk)+'</td></tr>').join("")+
      '</tbody></table>'+
      '<p class="hint" style="margin-top:14px">Total estimated cost (fees only, position size excluded): ~$'+
      r.farm_plan.reduce((a,s)=>a+s.est_cost_usd,0)+' · total time ~'+
      r.farm_plan.reduce((a,s)=>a+s.est_minutes,0)+' min spread over a month. Not financial advice; a farm plan never guarantees an airdrop.</p>';
    $("detail").classList.add("open");
    $("closeDetail").addEventListener("click", closeDetail);
    if(location.hash !== "#detail="+slug) history.replaceState(null,"","#detail="+slug);
  }
  function closeDetail(){ $("detail").classList.remove("open"); history.replaceState(null,"",location.pathname+location.search); }
  $("detail").addEventListener("click",(e)=>{ if(e.target.id==="detail") closeDetail(); });
  document.addEventListener("keydown",(e)=>{ if(e.key==="Escape") closeDetail(); });

  window.addEventListener("hashchange", applyHash);
  applyHash();
})();
