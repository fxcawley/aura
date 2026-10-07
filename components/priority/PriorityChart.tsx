'use client';

import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { compact, priorityArtists, type PriorityArtist } from '@/lib/priority-demo';
import { artistMetrics, type VelocityMetric } from '@/lib/priority-metrics';
import s from './priority.module.css';

type IconName = 'chart' | 'bookmark' | 'search' | 'chevron' | 'arrow' | 'filter' | 'close' | 'globe' | 'note' | 'spotify' | 'instagram' | 'music' | 'mail' | 'info';
function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    chart: <path d="M4 19V12M10 19V5M16 19V9M22 19H2" />,
    bookmark: <path d="M6 3h12v18l-6-4-6 4z" />,
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
    chevron: <path d="m8 10 4 4 4-4" />,
    arrow: <path d="M6 18 18 6M6 6h12v12"/>,
    filter: <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></>,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    globe: <><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></>,
    note: <><path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h5"/></>,
    spotify: <><circle cx="12" cy="12" r="9"/><path d="M6 9c4-2 8-1 12 1M7 12c3-1 7-1 10 1M8 15c3-1 5 0 8 1"/></>,
    instagram: <><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17 6h.01"/></>,
    music: <><path d="M10 17V4l10-2v13M10 8l10-2"/><ellipse cx="6" cy="18" rx="4" ry="3"/><ellipse cx="16" cy="16" rx="4" ry="3"/></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
function Artwork({ artist, small = false }: { artist: PriorityArtist; small?: boolean }) {
  return <span aria-hidden="true" className={`${s.artwork} ${small ? s.smallArt : ''}`} style={{ '--art-a': artist.colors[0], '--art-b': artist.colors[1] } as CSSProperties}><span>{artist.name.split(' ').map(w => w[0]).join('')}</span></span>;
}
function Change({ value, points = false }: { value: number; points?: boolean }) {
  return <span className={value >= 0 ? s.positive : s.negative}>{value >= 0 ? '+' : '−'}{Math.abs(value).toFixed(points ? 0 : 1)}{points ? '' : '%'}</span>;
}
function Spark({ values, label, color = '#1ed760', score = false }: { values: number[]; label: string; color?: string; score?: boolean }) {
  const min = score ? 0 : Math.min(...values) * .8;
  const max = score ? 100 : Math.max(...values) * 1.08;
  const points = values.map((v, i) => `${i * 116 / (values.length - 1)},${37 - ((v - min) / (max - min || 1)) * 32}`).join(' ');
  return <svg viewBox="0 0 118 42" className={s.spark} role="img" aria-label={label}><title>{label}</title><polygon points={`0,42 ${points} 116,42`} fill={color} opacity=".07"/><polyline points={points} fill="none" stroke={color} strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"/></svg>;
}
function Velocity({ metric, unit, color, label }: { metric: VelocityMetric; unit: string; color: string; label: string }) {
  return <div className={s.velocity} title={`${label}: ${Math.round(metric.average).toLocaleString()} ${unit}, averaged over 7 days; ${metric.change.toFixed(1)}% vs. the previous 7 days.`}><div className={s.velocityNumbers}><strong>{compact(metric.average)}</strong><Change value={metric.change}/></div><div className={s.velocityBottom}><span>{unit}</span><Spark values={metric.daily} label={`${label}: daily values over the last 7 days`} color={color}/></div></div>;
}
function MetricGraph({ metric, label, id, color }: { metric: VelocityMetric; label: string; id: string; color: string }) {
  const data = metric.daily.map((value, i) => ({day: ['Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'][i], value}));
  return <div className={s.graph} role="img" aria-label={`Seven-day ${label} history`}>
    <ResponsiveContainer width="100%" height="100%"><AreaChart data={data} margin={{top: 8, right: 8, left: -15, bottom: 0}}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={.2}/><stop offset="100%" stopColor={color} stopOpacity={0}/></linearGradient></defs>
      <CartesianGrid vertical={false} stroke="#303030" strokeDasharray="3 5"/>
      <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{fill:'#a0a0a0',fontSize:10}} dy={6}/>
      <YAxis tickFormatter={compact} axisLine={false} tickLine={false} tick={{fill:'#888',fontSize:10}} tickCount={3}/>
      <Tooltip contentStyle={{background:'#282828',border:'1px solid #444',borderRadius:6,color:'#fff',fontSize:12}} formatter={(value: number)=>[compact(value),label]} labelFormatter={day=>`${day} · Demo snapshot`}/>
      <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={`url(#${id})`} isAnimationActive={false}/>
    </AreaChart></ResponsiveContainer>
  </div>;
}

type OutreachDraft = { recipient: string; message: string };
type ManualArtist = { id: string; profileUrl: string };
function ReachOut({ artist, draft, onChange, onClose }: { artist: PriorityArtist; draft?: OutreachDraft; onChange: (draft: OutreachDraft) => void; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const value = draft || {recipient:'',message:`Hi ${artist.name},\n\nI came across your music and really enjoyed “${artist.tracks[0]}”. I’d love to learn more about what you’re working on and connect.\n\nBest,\nJared`};
  async function copyDraft() {
    try { await navigator.clipboard.writeText(value.message); setCopied(true); setCopyError(false); }
    catch { setCopyError(true); }
  }
  return <section className={s.reachPanel} aria-label={`Reach out to ${artist.name}`}>
    <div className={s.sectionHeading}><div><span className={s.eyebrow}>START A CONVERSATION</span><h3>Reach out to {artist.name}</h3><p>Draft your introduction while the music is fresh.</p></div><button className={s.iconButton} onClick={onClose} aria-label="Close outreach draft"><Icon name="close"/></button></div>
    <div className={s.reachForm}><div><label htmlFor={`${artist.id}-recipient`}>Contact email</label><input id={`${artist.id}-recipient`} type="email" value={value.recipient} placeholder="Add an artist or manager email" onChange={e=>onChange({...value,recipient:e.target.value})}/><p className={s.muted}>Contact details aren’t connected in this preview.</p></div><div><label htmlFor={`${artist.id}-message`}>Your message</label><textarea id={`${artist.id}-message`} value={value.message} onChange={e=>{onChange({...value,message:e.target.value});setCopied(false);}}/><div className={s.draftActions}><span role="status">{copyError ? 'Copy unavailable. Select the message to copy it manually.' : copied ? 'Message copied.' : 'Draft only · Nothing is sent'}</span><button className={s.primaryButton} onClick={copyDraft}>{copied ? 'Copied' : 'Copy message'}</button></div></div></div>
  </section>;
}
function ArtistDashboard({ artist, saved, toggleSave, note, updateNote }: { artist: PriorityArtist; saved: boolean; toggleSave: () => void; note: string; updateNote: (value: string) => void }) {
  const [tab, setTab] = useState('Overview');
  const m = artistMetrics[artist.id];
  const metrics = [
    { key:'followers', label:'TikTok followers', unit:'new followers / day', icon:'music' as IconName, data:m.followers, color:'#9bd5e2' },
    { key:'likes', label:'TikTok likes', unit:'new likes / day', icon:'music' as IconName, data:m.likes, color:'#9bd5e2' },
    { key:'catalog', label:'Spotify · Top 10 tracks', unit:'streams / day', icon:'spotify' as IconName, data:m.catalog, color:'#1ed760' },
    { key:'instagram', label:'Instagram followers', unit:'new followers / day', icon:'instagram' as IconName, data:m.instagram, color:'#d1a5d7' },
  ];
  return <div className={s.dashboard}>
    <div className={s.dashboardBar}><div className={s.tabs} aria-label={`${artist.name} details`}>
      {['Overview','Tracks','Notes'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)} className={tab===t?s.activeTab:''}>{t}{t==='Notes' && !!note && <span className={s.noteDot}/>}</button>)}
    </div><span className={s.comparisonPeriod}>Last 7 days <span>vs. previous 7 days</span></span></div>
    {tab==='Overview' && <><div className={s.metricGrid}>{metrics.map(metric=><div className={s.metricCard} key={metric.key}><div className={s.metricLabel}><Icon name={metric.icon} size={16}/>{metric.label}</div><div className={s.metricNumber}>{compact(metric.data.average)}<Change value={metric.data.change}/></div><span className={s.metricUnit}>{metric.unit} · 7-day average</span><MetricGraph metric={metric.data} label={metric.unit} id={`${artist.id}-${metric.key}`} color={metric.color}/></div>)}</div><div className={s.insightGrid}><div><span className={s.eyebrow}>THE ARTIST</span><p>{artist.bio}</p><span className={s.contextMeta}><Icon name="globe" size={13}/>{artist.location} · {artist.genre}</span></div><div><span className={s.eyebrow}>ON YOUR RADAR</span><h4>{artist.signal}</h4><p>The top 10 tracks average {compact(m.catalog.average)} daily streams, {m.catalog.change>=0?'up':'down'} {Math.abs(m.catalog.change).toFixed(1)}% from the previous week.</p></div></div></>}
    {tab==='Tracks' && <div className={s.trackPanel}><div className={s.sectionHeading}><div><h3>The top 10</h3><p>The same 10 tracks used in this artist’s catalog velocity.</p></div><span className={s.catalogTotal}>{compact(m.catalog.average)} <small>streams / day combined</small></span></div><div className={s.trackHead}><span>Track</span><span>Streams / day</span><span>vs. prior 7 days</span></div>{m.tracks.map(track=><div className={s.trackRow} key={track.title}><div><Artwork artist={artist} small/><strong>{track.title}</strong></div><span>{compact(track.streams.average)}</span><Change value={track.streams.change}/></div>)}</div>}
    {tab==='Notes' && <div className={s.notesPanel}><div className={s.sectionHeading}><div><h3>Your take on {artist.name}</h3><p>Listening notes, questions, and next steps.</p></div><Icon name="note"/></div><label htmlFor={`${artist.id}-notes`}>Research notes</label><textarea id={`${artist.id}-notes`} value={note} onChange={e=>updateNote(e.target.value)} placeholder="What stands out? What would you like to explore next?"/><p className={s.muted}>Saved automatically in this browser.</p></div>}
    <div className={s.dashboardFooter}><span>Illustrative artist and metrics · Sep 5–11, 2026</span><button onClick={toggleSave} aria-pressed={saved}><Icon name="bookmark" size={15}/>{saved?'Remove from My List':'Add to My List'}</button></div>
  </div>;
}

export default function PriorityChart() {
  const [view,setView] = useState('all');
  const [genre,setGenre] = useState('All genres');
  const [filtersOpen,setFiltersOpen] = useState(false);
  const [definitionsOpen,setDefinitionsOpen] = useState(false);
  const [expanded,setExpanded] = useState<string[]>([]);
  const [saved,setSaved] = useState<string[]>([]);
  const [manualArtists,setManualArtists] = useState<ManualArtist[]>([]);
  const [addArtistOpen,setAddArtistOpen] = useState(false);
  const [manualUrl,setManualUrl] = useState('');
  const [notes,setNotes] = useState<Record<string,string>>({});
  const [drafts,setDrafts] = useState<Record<string,OutreachDraft>>({});
  const [reachId,setReachId] = useState<string|null>(null);
  const [loaded,setLoaded] = useState(false);
  const [storageError,setStorageError] = useState(false);
  useEffect(()=>{
    try {
      // Keep the existing key so this visual revision preserves saved user work.
      const data = JSON.parse(localStorage.getItem('aura-priority-demo-v1') || '{}');
      if(Array.isArray(data.saved)) setSaved(data.saved.filter((id: unknown)=>typeof id==='string'));
      if(Array.isArray(data.manualArtists)) setManualArtists(data.manualArtists.filter((artist: unknown): artist is ManualArtist => !!artist && typeof artist==='object' && typeof (artist as ManualArtist).id==='string' && typeof (artist as ManualArtist).profileUrl==='string'));
      if(data.notes && typeof data.notes==='object' && !Array.isArray(data.notes)) setNotes(Object.fromEntries(Object.entries(data.notes).filter(([,v])=>typeof v==='string')) as Record<string,string>);
    } catch {setStorageError(true);}
    setLoaded(true);
  },[]);
  useEffect(()=>{if(loaded)try{localStorage.setItem('aura-priority-demo-v1',JSON.stringify({saved,manualArtists,notes}));}catch{setStorageError(true);}},[saved,manualArtists,notes,loaded]);
  const toggleSave = (id:string)=>setSaved(prev=>prev.includes(id)?prev.filter(v=>v!==id):[...prev,id]);
  const toggleExpanded = (id:string)=>setExpanded(prev=>prev.includes(id)?prev.filter(v=>v!==id):[...prev,id]);
  const list = priorityArtists.filter(a=>(view!=='saved'||saved.includes(a.id)) && (genre==='All genres'||a.genre===genre));
  const myListCount = saved.length + manualArtists.length;
  const reset = ()=>setGenre('All genres');
  function addManualArtist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const profileUrl = manualUrl.trim();
    if(!profileUrl) return;
    setManualArtists(prev=>[...prev,{id:`manual-${Date.now()}`,profileUrl}]);
    setManualUrl('');
    setAddArtistOpen(false);
  }
  return <div className={s.app}>
    <header className={s.topbar}>
      <a className={s.brand} href="/" aria-label="AuRa home"><span className={s.brandMark}><i/><i/><i/><i/></span>AuRa</a>
      <div className={s.topbarRight}><span className={s.demoBadge}><i/>Demo data</span><span className={s.avatar} title="Jared · A&R workspace">J</span></div>
    </header>
    <aside className={s.sidebar}>
      <nav aria-label="Workspace"><span className={s.navHeading}>Your workspace</span><button onClick={()=>setView('all')} className={view!=='saved'?s.navActive:''}><Icon name="chart"/>Priority chart</button><button onClick={()=>setView('saved')} className={view==='saved'?s.navActive:''}><Icon name="bookmark"/>My List<span>{myListCount}</span></button></nav>
      <div className={s.sidebarFooter}><span className={s.greenDot}/>A&R workspace<p>Good music deserves<br/>to be found.</p><span>AuRa · Design preview</span></div>
    </aside>
    <main className={s.main}>
      <nav className={s.mobileViews} aria-label="Workspace views">
        <button onClick={()=>setView('all')} className={view!=='saved'?s.mobileViewActive:''}><Icon name="chart"/>Priority chart</button>
        <button onClick={()=>setView('saved')} className={view==='saved'?s.mobileViewActive:''}><Icon name="bookmark"/>My List<span>{myListCount}</span></button>
      </nav>
      <section className={s.hero}><div className={s.cover} aria-hidden="true"><span>AuRa Research</span><div className={s.coverWaves}><i/><i/><i/><i/><i/><i/><i/><i/></div><strong>{view==='saved'?<>My<br/>Picks</>:<>What’s<br/>Moving</>}</strong></div><div className={s.heroCopy}><span className={s.eyebrow}>ARTIST DISCOVERY</span><h1>{view==='saved'?'My List':'Priority chart'}</h1><p>{view==='saved'?'The artists you want to keep close.':'The next wave starts here. Find the artists moving music forward.'}</p><div className={s.heroMeta}><strong>AuRa</strong><span>•</span><span className={s.snapshot}>Sep 11, 2026</span></div></div></section>
      <div className={s.chartContent}>
        <div className={s.toolbar}><div className={s.toolbarActions}>{view==='saved'&&<button className={`${s.addArtistButton} ${addArtistOpen?s.addArtistButtonActive:''}`} aria-expanded={addArtistOpen} aria-controls="manual-artist-form" onClick={()=>setAddArtistOpen(!addArtistOpen)}>+ Add artist</button>}<button className={s.filterButton} aria-expanded={filtersOpen} aria-controls="artist-filters" onClick={()=>setFiltersOpen(!filtersOpen)}><Icon name="filter" size={16}/>Filters{genre!=='All genres'&&<span className={s.greenDot}/>}</button><button className={s.iconButton} aria-label="How velocity is measured" aria-expanded={definitionsOpen} aria-controls="metric-definitions" onClick={()=>setDefinitionsOpen(!definitionsOpen)}><Icon name="info" size={19}/></button></div></div>
        {view==='saved'&&addArtistOpen&&<form className={s.manualArtistForm} id="manual-artist-form" onSubmit={addManualArtist}><div><label htmlFor="manual-artist-url">Post / song / artist profile URL</label><input id="manual-artist-url" type="url" autoFocus required value={manualUrl} onChange={e=>setManualUrl(e.target.value)} placeholder="Paste a TikTok, Spotify, or Instagram URL"/></div><div className={s.manualFormActions}><button type="button" onClick={()=>setAddArtistOpen(false)}>Cancel</button><button className={s.primaryButton} type="submit">Add to My List</button></div></form>}
        {filtersOpen&&<div className={s.filters} id="artist-filters"><label htmlFor="genre-filter">Genre</label><select id="genre-filter" value={genre} onChange={e=>setGenre(e.target.value)}><option>All genres</option>{Array.from(new Set(priorityArtists.map(a=>a.genre))).sort().map(g=><option key={g}>{g}</option>)}</select><button onClick={reset}>Reset filters</button></div>}
        {definitionsOpen&&<div className={s.definitions} id="metric-definitions"><strong>A week of momentum, at a glance.</strong><p>TikTok and Instagram velocity = average daily net new followers or likes across the last 7 days. Spotify velocity = average daily streams across the same top 10 tracks. Percentages compare with the previous 7 days. AuRa score history shows 30 days on a fixed 0–100 scale; the score change compares today with 7 days ago.</p><span>All artists, scores, and metrics in this preview are fictional.</span></div>}
        {view==='saved'&&manualArtists.length>0&&<section className={s.manualArtists} aria-label="Manually added artists"><div className={s.manualArtistsHeading}><div><span className={s.eyebrow}>MANUALLY ADDED</span><h2>Waiting for AuRa data</h2></div><span>{manualArtists.length} {manualArtists.length===1?'link':'links'}</span></div>{manualArtists.map(artist=><div className={s.manualArtistRow} key={artist.id}><Artwork artist={{name:'Pending artist',colors:['#31513c','#172a1d']} as PriorityArtist}/><div><strong>Pending artist identification</strong><a href={artist.profileUrl} target="_blank" rel="noreferrer">Open submitted URL <Icon name="arrow" size={11}/></a><span>Added manually · Artist and scoring data pending</span></div><button aria-label="Remove submitted URL from My List" onClick={()=>setManualArtists(prev=>prev.filter(item=>item.id!==artist.id))}>Remove</button></div>)}</section>}
        <div className={s.chartCaption}><span>Sorted by AuRa score <span>↓</span><b>•</b>Velocity vs. previous 7 days</span><button onClick={()=>{setExpanded([]);setReachId(null);}} disabled={!expanded.length&&!reachId}>Collapse all</button></div>
        <table className={s.priorityTable} aria-label="Priority chart, ordered by highest AuRa score">
          <colgroup><col className={s.artistCol}/><col className={s.scoreCol}/><col className={s.historyCol}/><col className={s.tiktokCol}/><col className={s.spotifyCol}/><col className={s.instagramCol}/><col className={s.reachCol}/></colgroup>
          <thead><tr><th scope="col">Artist</th><th scope="col">AuRa score<span>↓ Highest first</span></th><th scope="col">AuRa score history<span>Last 30 days</span></th><th scope="col"><span className={s.platformTitle}><Icon name="music" size={14}/>TikTok</span><span>7d follower / like velocity</span></th><th scope="col"><span className={s.platformTitle}><Icon name="spotify" size={14}/>Spotify catalog</span><span>7d velocity · Top 10 songs</span></th><th scope="col"><span className={s.platformTitle}><Icon name="instagram" size={14}/>Instagram</span><span>7d follower velocity</span></th><th scope="col"><span className={s.srOnly}>Reach out</span></th></tr></thead>
          {list.map(a=>{
            const open=expanded.includes(a.id), reach=reachId===a.id, m=artistMetrics[a.id];
            return <tbody key={a.id} className={open||reach?s.expanded:''}>
              <tr className={s.artistRow} onClick={()=>toggleExpanded(a.id)}>
                <td data-label="Artist"><button className={s.artistButton} aria-label={`${open?'Collapse':'Expand'} ${a.name} dashboard`} aria-expanded={open} aria-controls={`${a.id}-dashboard`} onClick={e=>{e.stopPropagation();toggleExpanded(a.id);}}><Artwork artist={a}/><span className={s.artistText}><strong>{a.name}</strong><span>{a.genre}</span></span><span className={open?s.chevronOpen:s.chevron}><Icon name="chevron" size={14}/></span></button></td>
                <td data-label="AuRa score"><div className={s.scoreCell}><strong>{a.score}</strong><span title="Change from 7 days ago"><Change value={m.scoreChange} points/></span></div></td>
                <td data-label="AuRa score history"><div className={s.history}><Spark values={m.scoreHistory} label={`${a.name}: AuRa score history over 30 days, from ${m.scoreHistory[0]} to ${a.score} on a 0–100 scale`} score color={m.scoreChange>=0?'#1ed760':'#d89494'}/></div></td>
                <td data-label="7d TikTok follower / like velocity"><div className={s.tiktokNumbers}><div><strong>{compact(m.followers.average)}</strong><span>followers / day</span><Change value={m.followers.change}/></div><div><strong>{compact(m.likes.average)}</strong><span>likes / day</span><Change value={m.likes.change}/></div></div></td>
                <td data-label="7d Spotify catalog velocity · Top 10 songs"><Velocity metric={m.catalog} unit="streams / day" color="#1ed760" label="Spotify top-10 catalog"/></td>
                <td data-label="7d Instagram follower velocity"><Velocity metric={m.instagram} unit="followers / day" color="#d1a5d7" label="Instagram followers"/></td>
                <td data-label="Reach out"><button className={`${s.reachButton} ${reach?s.reachActive:''}`} aria-label={`Reach out to ${a.name}`} aria-expanded={reach} aria-controls={`${a.id}-outreach`} onClick={e=>{e.stopPropagation();setReachId(reach?null:a.id);}}>Reach out<Icon name="arrow" size={13}/></button></td>
              </tr>
              {open&&<tr className={s.detailRow}><td colSpan={7}><div id={`${a.id}-dashboard`}><ArtistDashboard artist={a} saved={saved.includes(a.id)} toggleSave={()=>toggleSave(a.id)} note={notes[a.id]||''} updateNote={value=>setNotes(prev=>({...prev,[a.id]:value}))}/></div></td></tr>}
              {reach&&<tr className={s.detailRow}><td colSpan={7}><div id={`${a.id}-outreach`}><ReachOut artist={a} draft={drafts[a.id]} onChange={draft=>setDrafts(prev=>({...prev,[a.id]:draft}))} onClose={()=>setReachId(null)}/></div></td></tr>}
            </tbody>;
          })}
        </table>
        {list.length===0&&manualArtists.length===0&&<div className={s.empty}><Icon name={view==='saved'?'bookmark':'search'} size={30}/><h3>{view==='saved'?'Your next discovery belongs here.':'No artists found.'}</h3><p>{view==='saved'?'Add an artist manually or save one from the Priority chart.':'Try a different genre.'}</p>{view==='saved'?<button className={s.primaryButton} onClick={()=>setAddArtistOpen(true)}>Add artist</button>:<button className={s.primaryButton} onClick={reset}>Clear filters</button>}</div>}
        <div className={s.listFooter} aria-live="polite"><span>{view==='saved'?myListCount:list.length} artists{genre!=='All genres'?` · ${genre}`:''}</span><span>Click an artist to explore. Keep your place in the chart.</span></div>
        {storageError&&<p className={s.storageError} role="alert">Browser storage is unavailable. Notes and My List changes will only last for this session.</p>}
        <footer className={s.pageFooter}><strong>AuRa</strong><span>Early ears. Lasting impact.</span><span>Design preview · Illustrative data</span></footer>
      </div>
    </main>
  </div>;
}
