import { useEffect, useState } from "react";
import { Flame, ArrowUpRight } from "lucide-react";

type MenuItem = { key:string; title:string; price:number; description:string; active:boolean };

export default function MenuPage() {
  const [items,setItems]=useState<MenuItem[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{let active=true;fetch("/api/menu").then(async r=>{if(!r.ok)throw new Error("Menu could not be loaded.");return r.json()}).then(data=>{if(active)setItems(data.items||[])}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Menu could not be loaded.")}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[]);
  const choose = async (key:string) => {
    try { const session=await fetch("/api/customer-auth?action=me",{credentials:"same-origin"}); if(!session.ok)throw new Error("Sign in first"); window.location.assign("/?checkout=1&item="+encodeURIComponent(key)); }
    catch { window.location.assign("/login?"+new URLSearchParams({next:"order",item:key}).toString()); }
  };
  return <main className="site-shell gc-public-page">
    <header className="site-header"><a className="brand" href="/"><span className="brand-mark"><Flame /></span><span className="brand-type"><strong>GRILL CRAFT</strong><small>(PTY) LTD.</small></span></a><nav className="header-nav"><a href="/">Home</a><a href="/deals">Deals</a><a href="/track">Track order</a><a href="/account">My account</a></nav></header>
    <section className="gc-page-intro"><a className="gc-back-link" href="/">← Back to home</a><p className="eyebrow">STRAIGHT FROM THE FIRE</p><h1>Find your <em>favourite.</em></h1><p>Freshly grilled favourites, smoky sausages and generous combos. Choose your plate and sign in to order.</p></section>
    {loading?<p className="gc-public-message">Loading today’s menu…</p>:error?<p className="gc-public-message">{error}</p>:items.length===0?<p className="gc-public-message">The menu is being updated. Please check back shortly.</p>:<section className="gc-public-grid">{items.map(item=><article className="gc-public-food-card" key={item.key}><div className="gc-public-food-art"><Flame size={38}/><span>GRILL CRAFT</span></div><div className="gc-public-food-copy"><p className="eyebrow">FROM THE GRILL</p><h2>{item.title}</h2><p>{item.description}</p><div><strong>R{Number(item.price).toFixed(0)}</strong><button onClick={()=>choose(item.key)}>Select meal <ArrowUpRight size={16}/></button></div></div></article>)}</section>}
    <footer className="site-footer"><a className="footer-brand" href="/">GRILL CRAFT <span>(PTY) LTD.</span></a><p>Flame-grilled chicken, made for sharing.</p><div className="footer-utility"><a href="/deals">Deals & specials</a><a href="/track">Track order</a><a href="/login">Customer login</a></div></footer>
  </main>;
}
