import { Flame, ArrowUpRight } from "lucide-react";

const items = [
  { key: "quarter_chicken_chips", title: "Quarter chicken & chips", price: 50, description: "A quarter flame-grilled chicken served with golden chips." },
  { key: "half_chicken_chips", title: "Half chicken & chips", price: 90, description: "Half a flame-grilled chicken with a generous portion of chips." },
  { key: "full_chicken_chips", title: "Full chicken & chips", price: 150, description: "A whole flame-grilled chicken served with chips." },
  { key: "smoked_sausage_chips", title: "Juicy smoked sausage & chips", price: 35, description: "Smoky, juicy sausages served with golden chips." },
  { key: "quarter_chicken_sausage_chips", title: "Combo: quarter chicken, sausage & chips", price: 65, description: "A quarter chicken, smoked sausage and chips." },
  { key: "half_chicken_two_sausages_chips", title: "Half chicken, 2 sausages & chips", price: 120, description: "Half a flame-grilled chicken, two sausages and chips." },
  { key: "full_chicken_four_sausages_chips", title: "Full chicken, 4 sausages & chips", price: 210, description: "A full chicken, four smoked sausages and chips." },
  { key: "whole_chicken", title: "Whole chicken", price: 170, description: "A flame-grilled favourite, cooked low and slow." },
];

export default function MenuPage() {
  const choose = async (key: string) => {
    try { const session = await fetch("/api/customer-auth?action=me", { credentials: "same-origin" }); if (!session.ok) throw new Error("Sign in first"); window.location.assign("/?checkout=1&item=" + encodeURIComponent(key)); }
    catch { const params = new URLSearchParams({ next: "order", item: key }); window.location.assign("/login?" + params.toString()); }
  };
  return <main className="site-shell gc-public-page">
    <header className="site-header"><a className="brand" href="/"><span className="brand-mark"><Flame /></span><span className="brand-type"><strong>GRILL CRAFT</strong><small>(PTY) LTD.</small></span></a><nav className="header-nav"><a href="/">Home</a><a href="/deals">Deals</a><a href="/track">Track order</a><a href="/account">My account</a></nav></header>
    <section className="gc-page-intro"><p className="eyebrow">STRAIGHT FROM THE FIRE</p><h1>Find your <em>favourite.</em></h1><p>Freshly grilled favourites, smoky sausages and generous combos. Choose your plate and sign in to order.</p></section>
    <section className="gc-public-grid">{items.map(item => <article className="gc-public-food-card" key={item.key}><div className="gc-public-food-art"><Flame size={38}/><span>GRILL CRAFT</span></div><div className="gc-public-food-copy"><p className="eyebrow">FROM THE GRILL</p><h2>{item.title}</h2><p>{item.description}</p><div><strong>R{item.price}</strong><button onClick={() => choose(item.key)}>Select meal <ArrowUpRight size={16}/></button></div></div></article>)}</section>
    <footer className="site-footer"><a className="footer-brand" href="/">GRILL CRAFT <span>(PTY) LTD.</span></a><p>Flame-grilled chicken, made for sharing.</p><div className="footer-utility"><a href="/deals">Deals & specials</a><a href="/track">Track order</a><a href="/login">Customer login</a></div></footer>
  </main>;
}
