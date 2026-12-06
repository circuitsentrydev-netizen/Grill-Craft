import { useEffect, useState } from "react";
import { ArrowUpRight, Flame } from "lucide-react";
import { apiRequest } from "@/lib/api";

type Deal = { id:string; title:string; description:string; priceRand:number; originalPriceRand:number|null; imageUrl:string|null };

export default function DealsPage() {
  const [deals,setDeals]=useState<Deal[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{let active=true;apiRequest<{deals:Deal[]}>("/api/deals").then(r=>{if(active)setDeals(r.deals)}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Specials could not be loaded.")}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[]);
  return <main className="site-shell gc-public-page">
    <header className="site-header"><a className="brand" href="/"><span className="brand-mark"><Flame /></span><span className="brand-type"><strong>GRILL CRAFT</strong><small>(PTY) LTD.</small></span></a><nav className="header-nav"><a href="/">Home</a><a href="/menu">Our menu</a><a href="/track">Track order</a><a href="/account">My account</a></nav></header>
    <section className="gc-page-intro"><a className="gc-back-link" href="/">← Back to home</a><p className="eyebrow">FRESH FROM THE GRILL</p><h1>Good food. <em>Better deals.</em></h1><p>Limited-time specials, made to share. Published offers appear here as soon as the kitchen puts them live.</p></section>
    {loading?<p className="gc-public-message">Loading current specials…</p>:error?<p className="gc-public-message">{error}</p>:deals.length===0?<p className="gc-public-message">No extra specials are live right now. Explore the full menu for today’s favourites.</p>:<section className="gc-public-grid">{deals.map(deal=><article className="gc-public-food-card" key={deal.id}><div className="gc-public-food-art">{deal.imageUrl?<img src={deal.imageUrl} alt={deal.title}/>:<Flame size={38}/>}</div><div className="gc-public-food-copy"><p className="eyebrow">GRILL CRAFT SPECIAL</p><h2>{deal.title}</h2><p>{deal.description}</p><div><strong>R{deal.priceRand.toFixed(0)}</strong>{deal.originalPriceRand&&<del>R{deal.originalPriceRand.toFixed(0)}</del>}<button onClick={async()=>{try{const r=await fetch("/api/customer-auth?action=me",{credentials:"same-origin"});if(r.ok){window.location.assign("/?checkout=1&deal="+encodeURIComponent(deal.id));return}}catch{}window.location.assign("/login?next=order&deal="+encodeURIComponent(deal.id))}}>Order this deal <ArrowUpRight size={16}/></button></div></div></article>)}</section>}
    <footer className="site-footer"><a className="footer-brand" href="/">GRILL CRAFT <span>(PTY) LTD.</span></a><p>Flame-grilled chicken, made for sharing.</p><div className="footer-utility"><a href="/menu">Our menu</a><a href="/track">Track order</a></div></footer>
  </main>;
}
