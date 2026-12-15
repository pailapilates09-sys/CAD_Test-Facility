const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const num = value => Number(value).toLocaleString('en-IN');
export const extractionFormats = [
  {id:'jsonl',label:'JSONL',role:'The inventory',where:'MSCS · LSA · MSCH',why:'One structured record per line. We can add, check and resume batches without rebuilding one giant document.',example:'{"name":"Example.pdf","object_type":"file",\n "extraction_status":"pending_content_extraction"}',note:'Illustrative record; not a source excerpt.'},
  {id:'json',label:'JSON',role:'The saved state',where:'Progress · checkpoints · source maps',why:'Stores the current boundary and its evidence in a form the website and checks can read.',example:'checkpoint → counts → next batch → verification',note:'A checkpoint describes the saved work; it does not contain every source document.'},
  {id:'sqlite',label:'SQLite',role:'The query index',where:'MSCS · provisional LSA metadata',why:'A portable database for searching, grouping and joining the recorded inventory.',example:'Find recorded PDFs → filter status → trace source',note:'The query index is not yet a full-text knowledge base.'},
  {id:'csv',label:'CSV',role:'Portable rows',where:'AEC normalized rates · provisional LSA metadata',why:'Simple tabular interchange for inspection and analysis.',example:'Record ID · label · unit · rate · source',note:'The LSA table covers observed metadata; its historical identity gap remains open.'},
  {id:'sheets',label:'Sheets',role:'The review tables',where:'Local/Main registers · LSA · AEC',why:'People can inspect structured rows, links and rate observations, with the existing native table structure preserved.',example:'AEC: unit · rate · date · location · source · confidence',note:'Comparable rates need compatible specifications, units, dates and locations.'},
  {id:'markdown',label:'Markdown',role:'The explanation',where:'Read-first files · reports · checkpoints',why:'Keeps the meaning, decisions and continuation instructions readable and easy to version.',example:'What was verified\nWhat remains\nWhere to resume',note:'The report explains the structured records; it does not replace them.'},
  {id:'recovery',label:'ZIP + SHA-256',role:'The recovery evidence',where:'Rollback packages · checksums',why:'ZIP preserves a set of files. SHA-256 helps detect changes to the particular object that was hashed.',example:'Saved files → byte/hash readback → recoverable boundary',note:'A manifest checksum verifies the manifest, not every file listed inside it.'}
];

const stage = (label,state,text) => ({label,state,text});
const contentStage = lane => lane.contentEvidence?.pagesThisRun
  ? stage('Read content','partial',num(lane.contentEvidence.pagesThisRun)+' page texts this run; review required')
  : stage('Read content','pending',lane.contentExtraction);
const rateLocator = (rate, source) => {
  if (rate.sourceLocator && rate.pdfPage == null) return rate.sourceLocator;
  const printed = rate.printedPage ?? source.printedPage;
  const pdf = rate.pdfPage ?? source.pdfPage;
  if (printed != null && pdf != null) return `${printed} / ${pdf}`;
  return rate.sourceLocator ?? '';
};
export function buildExtractionView(status) {
  const byId = Object.fromEntries(status.lanes.map(lane=>[lane.id,lane]));
  for(const id of ['MSCS','LSA','AEC','MSCH'])if(!byId[id])throw Error('Missing extraction lane '+id);
  const definitions = {
    MSCS:{title:'Structural research',short:'Integrity gate',available:['Search the recorded file inventory.','Check integrity for files with verified source hashes.'],outputs:[['Cited research answers','Extract document text/OCR and preserve page citations.'],['Topics & formula registry','Classify content and check formulas against their sources.']],stages:l=>[stage('Inventory','recorded',num(l.inventory.files)+' files recorded'),stage('Integrity','gate',num(l.metric.done)+' / '+num(l.metric.total)+' files hashed'),contentStage(l),stage('Validate','pending','Citations and formulas pending'),stage('Use knowledge','pending','Research answers pending')]},
    LSA:{title:'Lok Sewa study',short:'Baseline gap',available:['Find recorded study documents and lecture files.','Locate the two unresolved historical inventory gaps.'],outputs:[['Searchable lectures','Transcribe selected videos with timestamps.'],['Revision & practice','Extract notes, map syllabus topics and verify answers.']],stages:l=>[stage('Inventory','recorded',num(l.inventory.files)+' files recorded'),stage('Integrity','gate',num(l.metric.remaining)+' historical files unresolved'),contentStage(l),stage('Validate','pending','Syllabus and answer checks pending'),stage('Use knowledge','partial','Practice questions indexed. Answer review pending.')]},
    AEC:{title:'Engineering costs',short:'Partial rate tables',available:['Inspect existing source-linked rate observations.','Compare observations only where unit, specification, place and date are compatible.'],outputs:[['Rate benchmarks','Reconcile the terminal evidence and validate compatible observations.'],['Quantity × rate estimates','Supply checked quantities, complete components and tax/transport assumptions.']],stages:l=>[stage('Inventory','recorded','Source register and rate tables exist'),(l.evidence.latestVerifiedBatch?stage('Integrity','recorded',l.evidence.latestVerifiedBatch+' source and readback verified'):l.evidence.g076RecoveryReissued?stage('Integrity','recorded','G076 PART1 recovery closure verified'):stage('Integrity','gate','G076 terminal reconciliation required')),stage('Read content','partial',l.evidence.ratesPresent?'Existing partial rate rows':'Rate evidence needs review'),stage('Validate','gate','Units, basis and acceptance checks'),stage('Use knowledge','partial','Rate lookup available; estimates conditional')]},
    MSCH:{title:'Hydropower research',short:'Catalogue running',available:['Find recorded datasets, documents, code and model files.','Resume the folder queue from the verified checkpoint.'],outputs:[['Rainfall & runoff analysis','Parse datasets and check units, time steps and missing values.'],['Watershed & model comparisons','Check coordinates, run/calibrate models and validate their results.']],stages:l=>[stage('Inventory','active',num(l.inventory.rows)+' records · '+num(l.inventory.pendingFolders)+' folders queued'),stage('Integrity','partial','Catalogue readback verified; source checks remain'),contentStage(l),stage('Validate','partial','Selected study checks complete. Model validation pending.'),stage('Use knowledge','partial','Read the indexed case studies. Basin analysis remains open.')]}
  };
  const lanes=['MSCH','MSCS','LSA','AEC'].map(id=>{
    const lane=byId[id],d=definitions[id];
    return {id,title:d.title,short:d.short,checkpoint:lane.checkpoint,contentExtraction:lane.contentExtraction,newRates:lane.newRates??[],rateSource:lane.rateSource??null,inventory:lane.inventory??null,metric:lane.metric??null,gate:lane.blocker,next:lane.next,available:d.available,outputs:d.outputs.map(([title,requires])=>({title,requires})),stages:d.stages(lane),sync:{local:lane.sync.local,main:lane.sync.mainConsumed,pending:lane.sync.pendingSequences}};
  });
  const inventories=lanes.filter(lane=>lane.inventory);
  return {schema:'extraction-visual-view.v1',checkedAt:status.checkedAt,sourceCheckpoints:Object.fromEntries(lanes.map(lane=>[lane.id,lane.checkpoint])),inventory:{fileOccurrences:inventories.reduce((n,lane)=>n+lane.inventory.files,0),folderOccurrences:inventories.reduce((n,lane)=>n+lane.inventory.folders,0),collections:inventories.length,aecCountedSeparately:true,deduplicatedAcrossCollections:false},hashed:{lane:'MSCS',done:byId.MSCS.metric.done,total:byId.MSCS.metric.total},pendingFolders:{lane:'MSCH',count:byId.MSCH.inventory.pendingFolders},allAcknowledged:lanes.every(lane=>lane.sync.pending===0),overallCompletionPercent:null,lanes,formats:extractionFormats};
}

function renderLane(lane,index){
  const inv=lane.inventory;
  const inventory=inv?`<div class="xe-inventory"><div><strong>${num(inv.files)}</strong><span>files</span></div><div><strong>${num(inv.folders)}</strong><span>folders / roots</span></div><p>Recorded occurrences in this collection. ${lane.id==='MSCH'?'Full corpus total remains unknown.':'This is an inventory count, not a content-extraction score.'}</p></div>`:`<div class="xe-inventory xe-rates"><strong>Partial structured rates</strong><p>A source-linked rate table already exists. The corpus-wide record total is not established here.</p></div>`;
  const measure=lane.id==='MSCS'?`<div class="xe-measure"><div><b>Source hashing only</b><span>${num(lane.metric.done)} / ${num(lane.metric.total)}</span></div><meter min="0" max="${lane.metric.total}" value="${lane.metric.done}">${lane.metric.done} of ${lane.metric.total}</meter><p>${num(lane.metric.remaining)} files deferred. This bar measures hashing, not knowledge extracted.</p></div>`:'';
  return `<article id="xe-panel-${lane.id}" role="tabpanel" aria-labelledby="xe-tab-${lane.id}" data-lane-panel="${lane.id}" tabindex="0"${index?' hidden':''}>
  <div class="xe-panel-title"><div><p class="xe-kicker">${esc(lane.id)} · ${esc(lane.checkpoint)}</p><h3>${esc(lane.title)}</h3></div><span class="xe-state ${lane.id==='MSCH'?'active':'gate'}">${esc(lane.short)}</span></div>
  <ol class="xe-journey" aria-label="${esc(lane.id)} extraction stages">${lane.stages.map((s,i)=>`<li class="${s.state}"><span class="xe-stage-index">0${i+1}</span><b>${esc(s.label)}</b><span>${esc(s.text)}</span><small>${({recorded:'Recorded',active:'In progress',gate:'Needs resolution',pending:'Pending',partial:'Partial'})[s.state]}</small></li>`).join('')}</ol>
  <div class="xe-lane-columns"><section class="xe-now"><p class="xe-kicker">Available now</p><h4>A map of the evidence</h4>${inventory}${measure}<ul>${lane.available.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></section><section class="xe-potential"><p class="xe-kicker">Possible next products</p><h4>What this can become</h4><p class="xe-unfinished">These are proposed products, not completed findings.</p>${lane.outputs.map(o=>`<details><summary>${esc(o.title)} <span aria-hidden="true">＋</span></summary><p><b>Needs:</b> ${esc(o.requires)}</p></details>`).join('')}</section></div>
  ${lane.newRates.length?renderRates(lane.newRates,lane.rateSource):''}
  <div class="xe-next"><div><span class="xe-kicker">What must happen next</span><p><b>${esc(lane.next.batch)} · ${esc(lane.next.target)}</b></p><p>${esc(lane.gate)}</p></div><a href="#current-status" data-open-evidence>Read checkpoint evidence ↗</a></div>
  </article>`;
}

function renderRates(rates, source) {
  const hasSourceIds = rates.some(rate => rate.sourceId);
  const hasWorkbookRows = rates.some(rate => rate.sourceId && rate.pdfPage == null && rate.sourceLocator);
  const locationHeader = hasWorkbookRows ? 'Page or workbook cell' : 'Printed / PDF page';
  const scope = source.scope ?? (hasWorkbookRows || source.pdfPages ? 'See the source location for each observation' : `PDF p${source.pdfPage} / printed p${source.printedPage}`);
  const rows = rates.map(rate => {
    const unresolved = rate.status === 'Unresolved';
    const status = unresolved ? ' · <a href="#extraction-issues">Applicability unresolved</a>' : '';
    return `<tr${unresolved ? ' data-rate-state="UNRESOLVED"' : ''}><th scope="row">${esc(rate.id)}</th><td>${esc(rate.label)}${status}</td><td>${Number(rate.rateNPR).toFixed(2)}</td><td>${esc(rate.unitDetail ?? rate.unit)}</td>${hasSourceIds ? `<td>${esc(rate.sourceId)}</td>` : ''}<td>${esc(rateLocator(rate, source))}</td></tr>`;
  }).join('');
  return `<section class="xe-source-rates"><h4>New source-derived rate observations</h4><p>Government published benchmarks · FY${esc(source.fiscalYear)} · ${esc(scope)}. Exact Gregorian effective day is unasserted. Check place, specification and date before applying a benchmark.</p><div class="table-wrap"><table><thead><tr><th scope="col">Observation</th><th scope="col">Material</th><th scope="col">NPR</th><th scope="col">Source unit</th>${hasSourceIds?'<th scope="col">Source ID</th>':''}<th scope="col">${locationHeader}</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function renderRunWork(status,view){
 const work=status.execution?.laneWork;if(!work)return '';
 const summaries={
  MSCH:num(work.MSCH.inventoryCheckpoints)+' inventory checkpoints; '+num(work.MSCH.addedRows)+' file records added',
  MSCS:num(work.MSCS.newIntegrityProofs)+' larger-file hash proofs; canonical promotion pending',
  LSA:num(work.LSA.newIntegrityProofs)+' subset hash proofs; historical variance preserved',
  AEC:num(work.AEC.existingRatesSourceVerified)+' existing rates source-verified; no new rate rows'
 };
 const pending={MSCH:num(status.lanes.find(l=>l.id==='MSCH').inventory.pendingFolders)+' queued folders; content parsing',MSCS:'Canonical hash promotion; remaining oversized/native files',LSA:'Two historical file identities; full inventory freeze',AEC:'Formal terminal reissue; next source unit'};
 for(const id of Object.keys(summaries)){if(work[id]?.summary)summaries[id]=work[id].summary;if(work[id]?.pending)pending[id]=work[id].pending;}
 return `<section class="xe-run-work" aria-labelledby="xe-run-work-title"><h3 id="xe-run-work-title">Verified work in this run</h3><p>Each row separates the verified result from the work still open.</p><div class="table-wrap"><table><thead><tr><th scope="col">Lane</th><th scope="col">Verified this run</th><th scope="col">Still pending</th></tr></thead><tbody>${view.lanes.map(l=>`<tr><th scope="row">${esc(l.id)}</th><td>${esc(summaries[l.id])}</td><td>${esc(pending[l.id])}</td></tr>`).join('')}</tbody></table></div></section>`;
}

function renderIssueComparison(comparison) {
  if (!comparison?.rows?.length) return '';
  const rows = comparison.rows.map(row => `<li><strong>${esc(row.product)}</strong> · ${esc(row.cityFarmerNprPerKg)} NPR/kg farmer rate · ${esc(row.depotNprPer50Kg)} NPR depot bag · ${esc(row.derivedFarmerNprPer50Kg)} NPR at 50 × farmer rate · ${esc(row.differenceNpr)} NPR difference</li>`).join('');
  return `<ul aria-label="${esc(comparison.label)}">${rows}</ul>`;
}

function renderIssueRegister(status){
  const issues=status.issues;
  if(!Array.isArray(issues)||!issues.length)return '';
  const rows=issues.map(issue=>{
    const references=(issue.references??[]).filter(ref=>ref.url.startsWith('https://'))
      .map(ref=>'<a href="'+esc(ref.url)+'">'+esc(ref.label)+'</a>').join(' · ');
    return '<li data-extraction-issue="'+esc(issue.id)+'" data-issue-state="'+esc(issue.state)+'"><details><summary><strong>'+esc(issue.label)+'</strong> · '+esc(issue.state)+'</summary><p>'+esc(issue.evidence)+'</p>'+renderIssueComparison(issue.comparison)+'<p>'+esc(issue.next)+'</p>'+(references?'<p><small>'+references+'</small></p>':'')+'</details></li>';
  }).join('');
  return '<section class="xe-run-work" id="extraction-issues" aria-labelledby="extraction-issues-title"><h3 id="extraction-issues-title">Issue register</h3><p>'+issues.filter(x=>x.state==='RESOLVED').length+' resolved · '+issues.filter(x=>x.state==='UNRESOLVED').length+' unresolved · '+issues.filter(x=>x.state==='INCOMPLETE').length+' incomplete. <a href="./recovery/report.md">Read the investigation history and sources ↗</a></p><details><summary>Review all '+issues.length+' issues</summary><ul>'+rows+'</ul></details></section>';
}

export function renderExtractionExplorer(status){
  const view=buildExtractionView(status);
  return `<section class="block extraction-explorer" id="extraction-explorer" aria-labelledby="xe-title" data-extraction-view="${view.schema}">
  <div class="xe-intro"><div><p class="xe-kicker">Four-in-one extraction · visual guide</p><h2 id="xe-title">From files to usable answers</h2><p>See what is saved, where each project stands, and what still needs to happen before we can use its knowledge.</p></div><span class="xe-snapshot">Saved evidence<br><b>${esc(new Intl.DateTimeFormat('en-GB',{timeZone:status.timezone,day:'numeric',month:'short',year:'numeric'}).format(new Date(status.checkedAt)))}</b></span></div>
  <div class="xe-totals"><div><strong>${num(view.inventory.fileOccurrences)}</strong><span>catalogued file occurrences</span><small>${view.inventory.collections} collections · AEC rates counted separately</small></div><div><strong>${num(view.hashed.done)} <small>/ ${num(view.hashed.total)}</small></strong><span>MSCS source files hashed</span><small>Integrity stage only</small></div><div><strong>${num(view.pendingFolders.count)}</strong><span>MSCH folders still queued</span><small>Full corpus total is unknown</small></div></div>
  ${renderRunWork(status,view)}
  ${renderIssueRegister(status)}
  <p class="xe-boundary"><span aria-hidden="true">↳</span> Search selected hydropower studies, elasticity lessons and mock papers in the private index. Check equations against the original pages. Video transcripts, model interpretation and full rate coverage remain open.</p>
  <div id="extraction-roadmap" class="xe-roadmap"><div class="xe-section-title"><h3>Choose a project</h3><span>Stages show readiness, not equal percentages.</span></div><div class="xe-lane-tabs" role="tablist" aria-label="Extraction project">${view.lanes.map((lane,i)=>`<button type="button" role="tab" id="xe-tab-${lane.id}" aria-controls="xe-panel-${lane.id}" aria-selected="${!i}" tabindex="${i?-1:0}" data-lane-tab="${lane.id}"><b>${esc(lane.id)}</b><span>${esc(lane.title)}</span><small>${esc(lane.short)}</small></button>`).join('')}</div>${view.lanes.map(renderLane).join('')}<noscript><p>Project switching needs JavaScript. The complete four-lane checkpoint table is available in the evidence section below.</p></noscript></div>
  <section class="xe-format-map" aria-labelledby="xe-formats-title"><div class="xe-section-title"><div><p class="xe-kicker">Why these formats?</p><h3 id="xe-formats-title">One body of evidence, different jobs</h3></div><span>Choose a format to see its role.</span></div><div class="xe-format-layout"><div class="xe-format-buttons" role="group" aria-label="Stored formats">${view.formats.map((f,i)=>`<button type="button" data-format="${f.id}" aria-controls="xe-format-${f.id}" aria-pressed="${!i}"><b>${esc(f.label)}</b><span>${esc(f.role)}</span></button>`).join('')}</div><div class="xe-format-panels">${view.formats.map((f,i)=>`<article id="xe-format-${f.id}" data-format-panel="${f.id}"${i?' hidden':''}><span class="xe-format-tag">${esc(f.label)}</span><h4>${esc(f.role)}</h4><p>${esc(f.why)}</p><p class="xe-format-where">Used in: ${esc(f.where)}</p><pre>${esc(f.example)}</pre><small>${esc(f.note)}</small></article>`).join('')}</div></div><p class="xe-originals"><b>Original sources stay in their original formats:</b> PDF, Word, spreadsheets/CSV, presentations, images, videos, archives, R/Python/notebooks, GIS and hydrology-model files. Being catalogued does not mean their contents have all been converted or interpreted.</p></section>
  <section class="xe-hosting" aria-label="Repository and publication"><div><p class="xe-kicker">Where this work lives</p><h3>Part of CAD_Test-Facility</h3><p>Drive holds the evidence; structured registers preserve the saved work; GitHub Pages displays this snapshot. Actions builds and checks the published view. It does not run the Drive extraction.</p></div><div class="xe-host-links"><a href="https://github.com/pailapilates09-sys/CAD_Test-Facility">Repository ↗</a><a href="https://github.com/pailapilates09-sys/CAD_Test-Facility/actions/workflows/pages.yml">Build & deployment ↗</a><a href="./recovery/report.md">Full report & derivations ↗</a><a href="./extraction-view.json" download>Download this view · JSON ↓</a></div></section>
  </section>`;
}
