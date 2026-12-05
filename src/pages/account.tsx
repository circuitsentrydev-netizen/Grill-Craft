import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, Flame, LogOut, RefreshCw, UserRound } from "lucide-react";
import { apiRequest } from "@/lib/api";

type Customer = { id: string; name: string; email: string; phone: string };
type CustomerOrder = { id: string; customerName: string; phone: string; itemName: string; flavour: string; quantity: number; totalRand: number; status: string; paymentStatus: string; createdAt: string };

const labels: Record<string,string> = { new: "Received", confirmed: "Confirmed", preparing: "Preparing", ready: "Ready for collection / delivery", completed: "Completed", cancelled: "Cancelled" };
const money = (value:number) => "R" + Number(value).toFixed(2);

export default function AccountPage() {
  const [customer,setCustomer]=useState<Customer|null>(null);
  const [orders,setOrders]=useState<CustomerOrder[]>([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [form,setForm]=useState({name:"",email:"",phone:""});
  const [currentPassword,setCurrentPassword]=useState("");
  const [newPassword,setNewPassword]=useState("");
  const load = useCallback(async () => {
    const me = await apiRequest<{customer:Customer}>("/api/customer-auth?action=me");
    setCustomer(me.customer);
    setForm({name:me.customer.name,email:me.customer.email,phone:me.customer.phone||""});
    const mine = await apiRequest<{orders:CustomerOrder[]}>("/api/orders?resource=mine");
    setOrders(mine.orders);
  },[]);
  useEffect(()=>{let active=true;load().catch(e=>{if(active)setError(e instanceof Error?e.message:"Please sign in to view your account.");}).finally(()=>{if(active)setLoading(false)});const timer=window.setInterval(()=>{load().catch(()=>{});},12000);return()=>{active=false;window.clearInterval(timer)}},[load]);
  const save = async (event:FormEvent<HTMLFormElement>) => {
    event.preventDefault();setSaving(true);setError("");setNotice("");
    try { const result=await apiRequest<{customer:Customer}>("/api/customer-auth?action=profile",{method:"PATCH",body:JSON.stringify({...form,currentPassword,newPassword})});setCustomer(result.customer);setForm({name:result.customer.name,email:result.customer.email,phone:result.customer.phone||""});setCurrentPassword("");setNewPassword("");setNotice("Your account details have been updated.");}
    catch(e){setError(e instanceof Error?e.message:"Your details could not be saved.");}finally{setSaving(false)}
  };
  const logout=async()=>{await apiRequest("/api/customer-auth?action=logout",{method:"POST",body:JSON.stringify({})});window.location.assign("/login")};
  if(loading)return <main className="site-shell tracking-shell"><section className="tracking-page"><p className="eyebrow">YOUR ACCOUNT</p><h1>Loading <em>your table.</em></h1></section></main>;
  if(!customer)return <main className="site-shell tracking-shell"><header className="site-header"><a className="brand" href="/"><span className="brand-mark"><Flame/></span><span className="brand-type"><strong>GRILL CRAFT</strong><small>(PTY) LTD.</small></span></a></header><section className="tracking-page"><h1>Sign in to <em>continue.</em></h1><p className="dialog-copy">{error||"Your account is required to view your orders."}</p><a className="dialog-done" href="/login">Sign in <ArrowUpRight size={16}/></a></section></main>;
  return <main className="site-shell tracking-shell">
    <header className="site-header"><a className="brand" href="/"><span className="brand-mark"><Flame/></span><span className="brand-type"><strong>GRILL CRAFT</strong><small>(PTY) LTD.</small></span></a><nav className="header-nav"><a href="/menu">Menu</a><a href="/deals">Deals</a><a href="/">Home</a><button className="header-order" onClick={()=>void logout()}>Sign out <LogOut size={15}/></button></nav></header>
    <section className="tracking-page account-page">
      <p className="eyebrow">YOUR GRILL CRAFT ACCOUNT</p><h1>Welcome, <em>{customer.name.split(" ")[0]}.</em></h1><p className="dialog-copy">Manage your details and follow every order from the kitchen to your door.</p>
      <section className="tracking-result"><div className="tracking-result-head"><div><p className="eyebrow">PROFILE DETAILS</p><h2><UserRound size={20}/> Your information</h2></div></div>
        <form className="order-form tracking-form" onSubmit={save}>
          <label>Full name<input required maxLength={100} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
          <label>Email address<input required type="email" maxLength={254} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label>
          <label>Mobile number<input required type="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="e.g. 071 234 5678"/></label>
          <label>Current password <span className="dialog-footnote">(only needed to change password)</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/></label>
          <label>New password <span className="dialog-footnote">(leave blank to keep current password)</span><input type="password" minLength={8} maxLength={200} autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label>
          {notice&&<p className="dialog-footnote">{notice}</p>}{error&&<p className="form-error" role="alert">{error}</p>}
          <button className="dialog-done" disabled={saving}>{saving?"Saving…":"Save profile"} <ArrowUpRight size={16}/></button>
        </form>
      </section>
      <section className="account-orders"><div className="tracking-result-head"><div><p className="eyebrow">YOUR ORDER HISTORY</p><h2>Orders & updates</h2></div><button className="text-order" onClick={()=>void load()}><RefreshCw size={15}/> Refresh</button></div>
        {orders.length===0?<p className="gc-public-message">Your orders will appear here once you place your first order.</p>:<div className="gc-public-grid">{orders.map(order=><article className="gc-public-food-card account-order-card" key={order.id}><div className="gc-public-food-art"><Flame size={34}/><span>#{order.id.slice(0,8).toUpperCase()}</span></div><div className="gc-public-food-copy"><p className="eyebrow">{new Date(order.createdAt).toLocaleString("en-ZA")}</p><h2>{order.itemName}</h2><p>{order.flavour} · Qty {order.quantity}</p><strong>{money(order.totalRand)}</strong><p className="tracking-status">{labels[order.status]||order.status}</p><p className="dialog-footnote">Payment: {order.paymentStatus.replaceAll("_"," ")}</p><a className="text-order" href={"/track?order="+encodeURIComponent(order.id)+"&phone="+encodeURIComponent(order.phone)}>View live updates <ArrowUpRight size={15}/></a></div></article>)}</div>}
        <p className="dialog-footnote">Order statuses refresh automatically every 12 seconds while this page is open.</p>
      </section>
    </section>
    <footer className="site-footer"><a className="footer-brand" href="/">GRILL CRAFT <span>(PTY) LTD.</span></a><p>Flame-grilled chicken, made for sharing.</p></footer>
  </main>;
}
