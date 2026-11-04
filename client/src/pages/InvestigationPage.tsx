import {PortalSelect} from '../components/PortalSelect';
import { SearchField } from "../components/SearchField";
import "../components/OperationsWorkspace.css";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useWorkspace } from "../context/WorkspaceContext";
import { formatCairoDateTime } from "../lib/time";
import "./OperationsSuite.css";

export function InvestigationPage() {
  const { investigationItems, removeItem, clearInvestigation, isLoading } = useWorkspace();
  const [search, setSearch] = useState("");
  const [copyResult, setCopyResult] = useState("");
  const [filter, setFilter] = useState("all");
  const [notes, setNotes] = useState("");
  const visible = useMemo(() => investigationItems.filter(item=>(filter==="all"||item.kind===filter)&&`${item.title} ${item.subtitle}`.toLowerCase().includes(search.toLowerCase())), [filter, investigationItems, search]);
  const kinds = [...new Set(investigationItems.map((item) => item.kind))];

  function copyBrief() {
    const evidence = visible.map((item, index) => `${index + 1}. ${item.title}\n   ${item.subtitle}\n   ${window.location.origin}${item.path}`).join("\n");
    const brief = `DMA investigation brief\nGenerated: ${new Date().toISOString()}\n\n${notes.trim() ? `Operator notes:\n${notes.trim()}\n\n` : ""}Evidence (${visible.length}):\n${evidence || "No evidence pinned."}`;
    void navigator.clipboard.writeText(brief).then(()=>setCopyResult("Investigation brief copied.")).catch(()=>setCopyResult("Clipboard unavailable. Select and copy your notes manually."));
  }

  return <div className="ops-page investigation-page operations-workspace">
    <section className="ops-hero"><div><span className="ops-eyebrow"><i /> Investigation workspace</span><h1>Investigation Workspace</h1><p>Pin orders, alerts, brokers, and securities from anywhere in the portal. Pinned evidence is saved with your user settings.</p></div><div className="ops-hero__actions"><button type="button" className="btn btn--secondary" onClick={copyBrief} disabled={!visible.length}>Copy client-ready brief</button><button type="button" className="btn btn--secondary" onClick={() => void clearInvestigation()} disabled={!investigationItems.length}>Clear case</button></div></section>
    <section className="investigation-toolbar"><div><strong>{investigationItems.length}</strong><span>Pinned evidence items</span></div><label>Search evidence<SearchField label="Search evidence" value={search} onChange={setSearch} placeholder="Title or details"/></label><label>Evidence type<PortalSelect value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All evidence</option>{kinds.map((kind) => <option value={kind} key={kind}>{kind}</option>)}</PortalSelect></label></section>
    {copyResult && <p role="status">{copyResult}</p>}
    <div className="investigation-layout">
      <section className="ops-panel investigation-board"><header><div><span>Case evidence</span><h2>Items to investigate</h2></div><small>{visible.length} visible</small></header>
        <div className="investigation-list">{visible.map((item) => <article key={item.id}><div className={`investigation-kind is-${item.kind}`}>{item.kind}</div><div><Link to={item.path}>{item.title}</Link><p>{item.subtitle}</p><time>Pinned {formatCairoDateTime(item.createdAtUtc)}</time></div><Link className="investigation-open" to={item.path}>Open ↗</Link><button type="button" className="investigation-remove" onClick={() => void removeItem(item.id)} aria-label={`Remove ${item.title}`}>×</button></article>)}
          {!visible.length && <div className="ops-empty ops-empty--embedded"><span>＋</span><h2>{investigationItems.length?'No matching evidence':'No evidence pinned'}</h2><p>{investigationItems.length?'Your pinned items are still saved. Try another search or clear the evidence filters.':'Use the + button in global search, an order journey, or the command-center alert actions to add evidence.'}</p>{investigationItems.length?<button className="btn btn--secondary" onClick={()=>{setSearch('');setFilter('all');}}>Clear evidence filters</button>:<Link className="btn btn--primary" to="/orders">Start with orders</Link>}</div>}
        </div>
      </section>
      <aside className="ops-panel investigation-notes"><header><div><span>Handoff</span><h2>Operator notes</h2><small>Copy the brief to retain these session notes.</small></div></header><textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Add the impact, checks completed, owner, and next action…" /><div className="investigation-checklist"><strong>Suggested brief</strong><label><input type="checkbox" /> Client code and rejection reason verified</label><label><input type="checkbox" /> Order journey reviewed</label><label><input type="checkbox" /> Broker and security configuration checked</label><label><input type="checkbox" /> Client-ready details copied</label></div><button type="button" className="btn btn--primary" onClick={copyBrief} disabled={!visible.length}>Copy investigation brief</button>{isLoading && <small>Loading your saved workspace…</small>}</aside>
    </div>
  </div>;
}
