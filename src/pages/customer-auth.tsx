import { useState, type FormEvent } from "react";
import { ArrowUpRight, Flame, LoaderCircle } from "lucide-react";

export default function CustomerAuthPage() {
  const [mode, setMode] = useState<"login" | "register">(window.location.pathname === "/register" ? "register" : "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setPending(true); setError("");
    try {
      const response = await fetch("/api/customer-auth?action=" + mode, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, email, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not sign in.");
      const params = new URLSearchParams(window.location.search);
      const returnToOrder = params.get("next") === "order";
      const checkoutUrl = "/?checkout=1" + (params.get("item") ? "&item=" + encodeURIComponent(params.get("item")!) : "") + (params.get("deal") ? "&deal=" + encodeURIComponent(params.get("deal")!) : "");
      window.location.assign(returnToOrder ? checkoutUrl : "/");
    } catch (e) { setError(e instanceof Error ? e.message : "Please try again."); }
    finally { setPending(false); }
  };
  return <main className="site-shell tracking-shell">
    <header className="site-header"><a className="brand" href="/"><span className="brand-mark"><Flame /></span><span className="brand-type"><strong>GRILL CRAFT</strong><small>(PTY) LTD.</small></span></a><nav className="header-nav"><a href="/">Back to menu</a></nav></header>
    <section className="tracking-page auth-page">
      <p className="eyebrow">YOUR GRILL CRAFT ACCOUNT</p>
      <h1>{mode === "login" ? <>Welcome <em>back.</em></> : <>Join the <em>table.</em></>}</h1>
      <p className="dialog-copy">{mode === "login" ? "Sign in to place and track your Grill Craft orders." : "Create an account to order your favourite flame-grilled meals."}</p>
      <form className="order-form tracking-form" onSubmit={submit}>
        {mode === "register" && <label>Full name<input required maxLength={100} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>}
        <label>Email address<input required type="email" maxLength={254} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label>Password<input required type="password" minLength={8} maxLength={200} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="dialog-done order-submit" type="submit" disabled={pending}>{pending ? <LoaderCircle className="spin" size={17}/> : null}{pending ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"} <ArrowUpRight size={16}/></button>
      </form>
      <p className="dialog-footnote">{mode === "login" ? "New to Grill Craft? " : "Already have an account? "}<button className="text-order" type="button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>{mode === "login" ? "Create an account" : "Sign in"}</button></p>
    </section>
    <footer className="site-footer"><a className="footer-brand" href="/">GRILL CRAFT <span>(PTY) LTD.</span></a><p>Flame-grilled chicken, made for sharing.</p></footer>
  </main>;
}
