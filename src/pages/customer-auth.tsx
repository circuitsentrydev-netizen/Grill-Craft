import { useState, type FormEvent } from "react";
import { ArrowUpRight, Flame, LoaderCircle } from "lucide-react";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function CustomerAuthPage() {
  const [mode, setMode] = useState<"login" | "register">(window.location.pathname === "/register" ? "register" : "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const switchMode = (next: "login" | "register") => {
    setMode(next);
    setError("");
    const nextPath = next === "register" ? "/register" : "/login";
    window.history.replaceState({}, "", nextPath + window.location.search);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const normalizedEmail = email.trim().toLowerCase();
    if (mode === "register" && !name.trim()) { setError("Enter your full name."); return; }
    if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 254) { setError("Enter a valid email address, for example name@example.com."); return; }
    if (password.length < 8 || password.length > 200) { setError("Your password must be between 8 and 200 characters."); return; }
    setPending(true);
    try {
      const response = await fetch("/api/customer-auth?action=" + mode, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: normalizedEmail, password }),
      });
      const contentType = response.headers.get("content-type") || "";
      const data = contentType.includes("application/json") ? await response.json() : {};
      if (!response.ok) throw new Error(data.error || "We couldn't complete your request. Please try again.");
      const params = new URLSearchParams(window.location.search);
      const returnToOrder = params.get("next") === "order";
      const checkout = new URLSearchParams();
      checkout.set("checkout", "1");
      if (params.get("item")) checkout.set("item", params.get("item")!);
      if (params.get("deal")) checkout.set("deal", params.get("deal")!);
      window.location.assign(returnToOrder ? "/?" + checkout.toString() : "/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setPending(false);
    }
  };

  return <main className="site-shell tracking-shell">
    <header className="site-header"><a className="brand" href="/"><span className="brand-mark"><Flame /></span><span className="brand-type"><strong>GRILL CRAFT</strong><small>(PTY) LTD.</small></span></a><nav className="header-nav"><a href="/menu">Explore menu</a><a href="/">Home</a></nav></header>
    <section className="tracking-page auth-page">
      <p className="eyebrow">YOUR GRILL CRAFT ACCOUNT</p>
      <h1>{mode === "login" ? <>Welcome <em>back.</em></> : <>Join the <em>table.</em></>}</h1>
      <p className="dialog-copy">{mode === "login" ? "Sign in to place and track your Grill Craft orders." : "Create an account to order your favourite flame-grilled meals."}</p>
      <form className="order-form tracking-form" onSubmit={submit} noValidate>
        {mode === "register" && <label>Full name<input required maxLength={100} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>}
        <label>Email address<input required type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={254} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" /></label>
        <label>Password<input required type="password" minLength={8} maxLength={200} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="dialog-done order-submit" type="submit" disabled={pending}>{pending ? <LoaderCircle className="spin" size={17}/> : null}{pending ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"} <ArrowUpRight size={16}/></button>
      </form>
      <p className="dialog-footnote">{mode === "login" ? "New to Grill Craft? " : "Already have an account? "}<button className="text-order" type="button" onClick={() => switchMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "Create an account" : "Sign in"}</button></p>
    </section>
    <footer className="site-footer"><a className="footer-brand" href="/">GRILL CRAFT <span>(PTY) LTD.</span></a><p>Flame-grilled chicken, made for sharing.</p></footer>
  </main>;
}
