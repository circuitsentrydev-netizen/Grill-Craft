import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUpRight, Bell, Check, Flame, LoaderCircle, Layers, MapPin, Menu, MessageCircle, X } from 'lucide-react';
import { Route, Switch } from 'wouter';
import AdminPage from '@/pages/admin';
import DriverPage from '@/pages/driver';
import NotFound from '@/pages/not-found';
import CustomerAuthPage from '@/pages/customer-auth';
import MenuPage from '@/pages/menu';
import DealsPage from '@/pages/deals';
import AccountPage from '@/pages/account';
import { apiRequest } from '@/lib/api';

const flavours = ['Mozambican Peri-Peri', 'Moroccan'];
const defaultMenuItems = [
  { key: 'quarter_chicken_chips', title: 'Quarter chicken & chips', price: 50, description: 'A quarter flame-grilled chicken served with golden chips.' },
  { key: 'half_chicken_chips', title: 'Half chicken & chips', price: 90, description: 'Half a flame-grilled chicken with a generous portion of chips.' },
  { key: 'full_chicken_chips', title: 'Full chicken & chips', price: 150, description: 'A whole flame-grilled chicken served with chips.' },
  { key: 'smoked_sausage_chips', title: 'Juicy smoked sausage & chips', price: 35, description: 'Smoky, juicy sausages served with golden chips.' },
  { key: 'quarter_chicken_sausage_chips', title: 'Combo: quarter chicken, sausage & chips', price: 65, description: 'A quarter chicken, smoked sausage and chips.' },
  { key: 'half_chicken_two_sausages_chips', title: 'Half chicken, 2 sausages & chips', price: 120, description: 'Half a flame-grilled chicken, two sausages and chips.' },
  { key: 'full_chicken_four_sausages_chips', title: 'Full chicken, 4 sausages & chips', price: 210, description: 'A full chicken, four smoked sausages and chips.' },
];

type Deal = {
  id: string;
  title: string;
  description: string;
  priceRand: number;
  originalPriceRand: number | null;
  imageUrl: string | null;
};

type OrderResponse = {
  order: {
    id: string;
    totalRand: number;
  };
};

type OrderOffer = {
  id: string | null;
  title: string;
  priceRand: number;
  menuItemKey?: string;
};

function PublicSite() {
  const [orderInfoOpen, setOrderInfoOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedFlavour, setSelectedFlavour] = useState(flavours[0]);
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'in_person' | 'delivery' | 'pickup' | 'bank_transfer' | 'yoco'>('in_person');
  const [orderError, setOrderError] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<OrderResponse['order'] | null>(null);
  const [orderOffer, setOrderOffer] = useState<OrderOffer>({
    id: null,
    title: 'Saturday Spread',
    priceRand: 220,
  });
  const [orderForm, setOrderForm] = useState({
    customerName: '',
    phone: '',
    quantity: '1',
    notes: '',
    sauceOption: 'none',
    deliveryAddress: '',
  });
  const [deals, setDeals] = useState<Deal[]>([]);
  const [menuItems, setMenuItems] = useState(defaultMenuItems);
  const [spreadAvailable, setSpreadAvailable] = useState(true);
  const [customerSignedIn, setCustomerSignedIn] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkSession = async () => {
      try {
        const session = await apiRequest<{ customer: { name: string; phone: string } }>('/api/customer-auth?action=me');
        setCustomerSignedIn(true);
        setOrderForm((current) => ({ ...current, customerName: session.customer.name || current.customerName, phone: session.customer.phone || current.phone }));
        if (params.get('checkout') !== '1') return;
        const item = params.get('item');
        if (item && item !== 'saturday_spread') {
          const selected = menuItems.find((entry) => entry.key === item);
          if (selected) setOrderOffer({ id: null, title: selected.title, priceRand: selected.price, menuItemKey: selected.key });
        } else if (item === 'saturday_spread') setOrderOffer({ id: null, title: 'Saturday Spread', priceRand: 220 });
        const dealId = params.get('deal');
        if (dealId) {
          const result = await apiRequest<{ deals: Deal[] }>('/api/deals');
          const selected = result.deals.find((entry) => entry.id === dealId);
          if (selected) setOrderOffer({ id: selected.id, title: selected.title, priceRand: selected.priceRand });
        }
        const repeatQuantity = Number(params.get('quantity'));
        if (Number.isInteger(repeatQuantity) && repeatQuantity >= 1 && repeatQuantity <= 20) setOrderForm(current => ({ ...current, quantity: String(repeatQuantity) }));
        setOrderInfoOpen(true);
        window.history.replaceState({}, '', '/');
      } catch {
        setCustomerSignedIn(false);
        if (params.get('checkout') === '1') window.location.assign('/login?next=order' + (params.get('item') ? '&item=' + encodeURIComponent(params.get('item')!) : '') + (params.get('deal') ? '&deal=' + encodeURIComponent(params.get('deal')!) : ''));
      }
    };
    void checkSession();
  }, []);
  useEffect(() => { let active = true; apiRequest<{ items: typeof defaultMenuItems }>('/api/menu').then(result => { if (active) setMenuItems(result.items); }).catch(() => undefined); return () => { active = false; }; }, []);
  useEffect(() => { let active = true; apiRequest<{ saturdaySpreadAvailable: boolean }>('/api/availability').then((result) => { if (active) setSpreadAvailable(result.saturdaySpreadAvailable); }).catch(() => { if (active) setSpreadAvailable(true); }); return () => { active = false; }; }, []);
  const [dealsError, setDealsError] = useState('');
  const [dealsLoading, setDealsLoading] = useState(true);

  useEffect(() => {
    if (!orderInfoOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOrderInfoOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [orderInfoOpen]);

  useEffect(() => {
    let active = true;
    apiRequest<{ deals: Deal[] }>('/api/deals')
      .then((result) => {
        if (active) setDeals(result.deals);
      })
      .catch((error: unknown) => {
        if (active) {
          setDealsError(error instanceof Error ? error.message : 'Specials could not be loaded.');
        }
      })
      .finally(() => {
        if (active) setDealsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleMenuItem = (item: typeof menuItems[number]) => {
    if (!customerSignedIn) { window.location.assign('/login?next=order&item=' + encodeURIComponent(item.key)); return; }
    setMenuOpen(false);
    setSubmittedOrder(null);
    setOrderError('');
    setOrderOffer({ id: null, title: item.title, priceRand: item.price, menuItemKey: item.key });
    setOrderInfoOpen(true);
  };

  const handleOrder = (deal?: Deal) => {
    if (!customerSignedIn) { window.location.assign(deal ? '/login?next=order&deal=' + encodeURIComponent(deal.id) : '/login?next=order&item=saturday_spread'); return; }
    setMenuOpen(false);
    setSubmittedOrder(null);
    setOrderError('');
    setOrderOffer(
      deal
        ? { id: deal.id, title: deal.title, priceRand: deal.priceRand }
        : { id: null, title: 'Saturday Spread', priceRand: 220 },
    );
    setOrderInfoOpen(true);
  };

  const logoutCustomer = async () => {
    try {
      await apiRequest('/api/customer-auth?action=logout', { method: 'POST', body: JSON.stringify({}) });
      setCustomerSignedIn(false);
      setMenuOpen(false);
      window.location.assign('/');
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : 'Could not sign out. Please try again.');
    }
  };

  const submitOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOrderSubmitting(true);
    setOrderError('');

    try {
      const result = await apiRequest<OrderResponse>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName: orderForm.customerName,
          phone: orderForm.phone,
          flavour: selectedFlavour,
          quantity: Number(orderForm.quantity),
          notes: orderForm.notes,
          dealId: orderOffer.id,
          sauceOption: orderForm.sauceOption,
          paymentMethod,
          deliveryAddress: paymentMethod === 'delivery' ? orderForm.deliveryAddress : '',
          menuItemKey: orderOffer.menuItemKey || null,
        }),
      });
      setSubmittedOrder(result.order);
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : 'Your order could not be placed. Please try again.');
    } finally {
      setOrderSubmitting(false);
    }
  };

  return (
    <main className="site-shell">
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Grill Craft home" data-testid="link-home">
          <span className="brand-mark"><Flame aria-hidden="true" /></span>
          <span className="brand-type">
            <strong>GRILL CRAFT</strong>
            <small>(PTY) LTD.</small>
          </span>
        </a>
        <nav className={`header-nav${menuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
          <a href="/menu" onClick={() => setMenuOpen(false)}>Our menu</a>
          <a href="/deals" onClick={() => setMenuOpen(false)}>Deals</a>
          <a href="/track" onClick={() => setMenuOpen(false)}>Track order</a>
          <a href={customerSignedIn ? "/account" : "/login"} onClick={() => setMenuOpen(false)}>{customerSignedIn ? "My account" : "Sign in / Register"}</a>
          {customerSignedIn && <button className="header-nav-logout" type="button" onClick={() => void logoutCustomer()}>Sign out</button>}
          <button className="header-order" onClick={() => handleOrder()} data-testid="button-order-header">
            Order now <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        </nav>
        <button
          className="mobile-menu-toggle"
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          data-testid="button-mobile-menu"
        >
          {menuOpen ? <X /> : <Menu />}
        </button>
      </header>

      <section className="hero" id="top" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> Flame-grilled, the Grill Craft way</p>
          <h1 id="hero-title">Welcome to<br />Grill <em>Craft.</em></h1>
          <p className="hero-intro">Wood-fire smoked BBQ, flame-grilled favourites and fresh sides — made to bring everyone to the table.</p>
          <a href="/menu" className="discover-link" data-testid="link-discover-spread">
            Explore the menu <ArrowDown size={15} aria-hidden="true" />
          </a>
          <div className="hero-stamp" aria-hidden="true">
            <span>FIRE</span><Flame /><span>FLAVOUR</span>
          </div>
        </div>

        <div className="poster-wrap" id="spread">
          <article className="menu-poster" aria-label="The Saturday Spread special">
            <div className="poster-grain" aria-hidden="true" />
            <aside className="poster-index">
              <span className="index-number">02</span>
              <span className="index-day">SATURDAY</span>
            </aside>
            <div className="poster-content">
              <p className="poster-kicker">THE SATURDAY SPREAD</p>
              <h2 id="poster-title">TWO HALVES.<br /><span>FULL-ON FEAST.</span></h2>
              <p className="poster-description">Two half chickens, sides &amp; rotis: homemade coleslaw, medium chips and four rotis.</p>
              <div className="price-block">
                <p className="price">R220</p>
                <p className="price-caption">Choose your fire-kissed flavour</p>
              </div>
              <ul className="flavour-list" aria-label="Choose a flavour">
                {flavours.map((flavour) => (
                  <li key={flavour}>
                    <button
                      className="flavour-choice"
                      type="button"
                      aria-pressed={selectedFlavour === flavour}
                      onClick={() => setSelectedFlavour(flavour)}
                    >
                      {flavour}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="order-deadline">{spreadAvailable ? "AVAILABLE TO ORDER TODAY" : "CURRENTLY UNAVAILABLE"}</p>
              <button className="poster-order" onClick={() => handleOrder()} disabled={!spreadAvailable} data-testid="button-order-saturday">
                <MessageCircle size={21} aria-hidden="true" />
                <span>Order Saturday’s</span>
                <ArrowUpRight size={19} aria-hidden="true" />
              </button>
            </div>
            <div className="poster-seal" aria-hidden="true"><span>GRILL<br />CRAFT</span><Flame /></div>
          </article>
          <p className="poster-caption"><span>01 / 01</span> A Saturday worth slowing down for.</p>
        </div>
        <div className="hero-rule" aria-hidden="true"><span /></div>
      </section>

      <section className="deals-section menu-selection" id="menu" aria-labelledby="menu-title">
        <div className="deals-heading">
          <div>
            <p className="eyebrow">Choose from the Grill Craft menu</p>
            <h2 id="menu-title">Pick your <em>plate.</em></h2>
          </div>
          <span className="deals-count">01 / MENU</span>
        </div>
        <div className="deals-grid">
          <article className="deal-card menu-product-card">
            <div className="deal-image deal-image-placeholder menu-product-art" aria-hidden="true"><Flame /></div>
            <div className="deal-copy">
              <p className="deal-label">SATURDAY SPECIAL · AVAILABLE TO ORDER TODAY</p>
              <h3>Two halves. Full-on feast.</h3>
              <p className="deal-description">Two half chickens, homemade coleslaw, medium chips and four rotis. Choose Peri-Peri or Moroccan.</p>
              <p className="deal-price"><strong>R220</strong></p>
              <button className="deal-order" onClick={() => handleOrder()} disabled={!spreadAvailable} data-testid="card-order-saturday">Select this meal <ArrowUpRight size={16} aria-hidden="true" /></button>
            </div>
          </article>
          {menuItems.map((item) => (
            <article className="deal-card menu-product-card" key={item.key}>
              <div className="deal-image deal-image-placeholder menu-product-art chicken-art" aria-hidden="true"><Flame /></div>
              <div className="deal-copy">
                <p className="deal-label">FROM THE GRILL</p>
                <h3>{item.title}</h3>
                <p className="deal-description">{item.description}</p>
                <p className="deal-price"><strong>R{item.price}</strong></p>
                <button className="deal-order" onClick={() => handleMenuItem(item)}>Select this meal <ArrowUpRight size={16} aria-hidden="true" /></button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="deals-section" aria-labelledby="deals-title">
        <div className="deals-heading">
          <div>
            <p className="eyebrow">From the grill, for a limited time</p>
            <h2 id="deals-title">This week’s <em>deals.</em></h2>
          </div>
          <span className="deals-count">{deals.length.toString().padStart(2, '0')} / LIVE</span>
        </div>
        {dealsLoading && <p className="deals-message" role="status">Checking this week’s specials…</p>}
        {!dealsLoading && dealsError && (
          <p className="deals-message deals-error" role="status">{dealsError}</p>
        )}
        {!dealsLoading && !dealsError && deals.length === 0 && (
          <p className="deals-message">No extra deals this week. The Saturday Spread is ready below.</p>
        )}
        {!dealsLoading && !dealsError && deals.length > 0 && (
          <div className="deals-grid">
            {deals.map((deal) => (
              <article className="deal-card" key={deal.id} data-testid={`card-deal-${deal.id}`}>
                {deal.imageUrl ? (
                  <img className="deal-image" src={deal.imageUrl} alt="" loading="lazy" />
                ) : (
                  <div className="deal-image deal-image-placeholder" aria-hidden="true"><Flame /></div>
                )}
                <div className="deal-copy">
                  <p className="deal-label">GRILL CRAFT SPECIAL</p>
                  <h3>{deal.title}</h3>
                  <p className="deal-description">{deal.description}</p>
                  <p className="deal-price">
                    <strong>R{deal.priceRand.toFixed(0)}</strong>
                    {deal.originalPriceRand !== null && (
                      <del>R{deal.originalPriceRand.toFixed(0)}</del>
                    )}
                  </p>
                  <button className="deal-order" onClick={() => handleOrder(deal)} data-testid={`button-order-deal-${deal.id}`}>
                    Order this deal <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="closing-note" aria-labelledby="closing-title">
        <div className="closing-number">SAT<br />02</div>
        <div className="closing-copy">
          <p className="eyebrow">Bring everyone to the table</p>
          <h2 id="closing-title">The good part<br />starts <em>at the table.</em></h2>
        </div>
        <div className="closing-action">
          <p>Saturday Spread · R220</p>
          <button className="text-order" onClick={() => handleOrder()} disabled={!spreadAvailable} data-testid="button-order-footer">
            {spreadAvailable ? "Order today" : "Currently unavailable"} <ArrowUpRight size={17} aria-hidden="true" />
          </button>
        </div>
      </section>

      <footer className="site-footer">
        <a className="footer-brand" href="#top" data-testid="link-footer-home">GRILL CRAFT <span>(PTY) LTD.</span></a>
        <p>Flame-grilled chicken, made for sharing.</p>
        <div className="footer-contact">
          <a href={`https://wa.me/${'27715477174'}`} target="_blank" rel="noreferrer">WhatsApp Fred · +27 71 871 8052</a>
          <span>Pickup: 12 Burgers Road, Austerville, Durban, 4052</span>
          <span>Delivery: orders over R200 in Wentworth, Bluff and Merebank. Other areas quoted by distance.</span>
        </div>
        <div className="footer-utility">
          <a className="footer-admin" href="/menu">Our menu</a>
          <a className="footer-admin" href="/deals">Deals</a>
          <a className="footer-admin" href="/track">Track order</a>
          <a className="footer-admin" href="/login">Customer login</a>
          <a className="footer-admin" href="/admin" data-testid="link-admin">Admin</a>
          <span className="footer-mark" aria-hidden="true">GC—02</span>
        </div>
      </footer>

      {orderInfoOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOrderInfoOpen(false);
        }}>
          <section className="order-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
            <button className="dialog-close" aria-label="Close order information" onClick={() => setOrderInfoOpen(false)} data-testid="button-close-order-info">
              <X size={19} />
            </button>
            {submittedOrder ? (
              <div className="order-success" role="status">
                <span className="dialog-icon"><Check size={23} /></span>
                <p className="eyebrow">Order received</p>
                <h2 id="dialog-title">You’re on<br /><em>the list.</em></h2>
                <p className="dialog-copy">
                  Order {submittedOrder.id.slice(0, 8).toUpperCase()} is saved. Grill Craft will contact you to confirm the details.
                </p>
                <p className="dialog-footnote">Estimated total · R{submittedOrder.totalRand.toFixed(0)}</p>
                {orderError && <p className="form-error" role="alert">{orderError}</p>}
                <p className="dialog-footnote">Payment choice: {paymentMethod === 'bank_transfer' ? 'Bank transfer — request verified account details on WhatsApp.' : paymentMethod === 'delivery' ? 'Pay in person when your order is delivered.' : paymentMethod === 'pickup' ? 'Pay in person when collecting your order.' : 'Pay in person when confirming your order.'}</p>
                <a className="dialog-done" target="_blank" rel="noreferrer" href={`https://wa.me/${(import.meta.env.VITE_WHATSAPP_NUMBER || '27718718052').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Hello Grill Craft, I have placed order ${submittedOrder.id.slice(0, 8).toUpperCase()} for ${orderForm.quantity} x ${orderOffer.title}. Flavour: ${selectedFlavour}. Total: R${submittedOrder.totalRand.toFixed(2)}. Payment: ${paymentMethod.toUpperCase()}. Name: ${orderForm.customerName}. Please confirm my order.`)}`}> <MessageCircle size={16} /> Send order to WhatsApp <ArrowUpRight size={16} /></a>
                <a className="text-order" href={'/track?order=' + encodeURIComponent(submittedOrder.id)}>Track this order</a>
                <button className="dialog-done" onClick={() => setOrderInfoOpen(false)} data-testid="button-close-order-success">
                  Done <ArrowUpRight size={16} />
                </button>
              </div>
            ) : (
              <>
                <span className="dialog-icon"><MessageCircle size={23} /></span>
                <p className="eyebrow">{orderOffer.id ? 'ORDER THIS SPECIAL' : 'ORDER THE SATURDAY SPREAD'}</p>
                <h2 id="dialog-title">Let’s get<br /><em>your order in.</em></h2>
                <p className="dialog-copy">
                  {orderOffer.id ? orderOffer.title : 'Two half chickens, sides and four rotis'} · R{orderOffer.priceRand.toFixed(0)} each.
                </p>
                <form className="order-form" onSubmit={submitOrder}>
                  <label>
                    Your name
                    <input
                      required
                      maxLength={100}
                      autoComplete="name"
                      value={orderForm.customerName}
                      onChange={(event) => setOrderForm({ ...orderForm, customerName: event.target.value })}
                      data-testid="input-order-name"
                    />
                  </label>
                  <label>
                    Mobile number
                    <input
                      required
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      maxLength={32}
                      value={orderForm.phone}
                      onChange={(event) => setOrderForm({ ...orderForm, phone: event.target.value })}
                      data-testid="input-order-phone"
                    />
                  </label>
                  <div className="order-form-row">
                    <label>
                      Quantity
                      <input
                        required
                        type="number"
                        min="1"
                        max="20"
                        step="1"
                        value={orderForm.quantity}
                        onChange={(event) => setOrderForm({ ...orderForm, quantity: event.target.value })}
                        data-testid="input-order-quantity"
                      />
                    </label>
                    <label>
                      Flavour
                      <select
                        value={selectedFlavour}
                        onChange={(event) => setSelectedFlavour(event.target.value)}
                        data-testid="select-order-flavour"
                      >
                        {flavours.map((flavour) => <option key={flavour}>{flavour}</option>)}
                      </select>
                    </label>
                  </div>
                  <label className="sauce-option">
                    <span>How would you like to order / pay?</span>
                    <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as typeof paymentMethod)}>
                      <option value="in_person">In person</option>
                      <option value="delivery">Pay upon delivery</option>
                      <option value="pickup">Pay on pickup</option>
                      <option value="bank_transfer">Bank transfer / EFT</option>
                      <option value="yoco" disabled>Yoco online payment — coming soon</option>
                    </select>
                  </label>
                  {paymentMethod === 'delivery' && <label className="sauce-option">
                    <span>Delivery address</span>
                    <textarea required maxLength={500} rows={3} autoComplete="street-address" placeholder="House / flat number, street, suburb, city, and any directions" value={orderForm.deliveryAddress} onChange={(event) => setOrderForm({ ...orderForm, deliveryAddress: event.target.value })} />
                    <small className="dialog-footnote">Please provide the full address where your order must be delivered.</small>
                  </label>}
                  <label className="sauce-option">
                    <span>Smothered-in-sauce dipping</span>
                    <select value={orderForm.sauceOption} onChange={(event) => setOrderForm({ ...orderForm, sauceOption: event.target.value })}>
                      <option value="none">No extra sauce</option>
                      <option value="smothered">Add smothered sauce for dipping</option>
                    </select>
                  </label>
                  <label>
                    Notes <span className="optional-label">Optional</span>
                    <textarea
                      maxLength={1000}
                      rows={2}
                      value={orderForm.notes}
                      onChange={(event) => setOrderForm({ ...orderForm, notes: event.target.value })}
                      data-testid="input-order-notes"
                    />
                  </label>
                  {paymentMethod === 'bank_transfer' && <p className="dialog-footnote">Request verified bank details from Grill Craft on WhatsApp. Your order is marked paid only after the transfer reflects.</p>}
                  {orderError && <p className="form-error" role="alert">{orderError}</p>}
                  <button className="dialog-done order-submit" type="submit" disabled={orderSubmitting} data-testid="button-submit-order">
                    {orderSubmitting ? <LoaderCircle size={17} className="spin" /> : <MessageCircle size={17} />}
                    {orderSubmitting ? 'Sending order…' : `Place order · R${(Math.max(1, Number(orderForm.quantity) || 1) * orderOffer.priceRand).toFixed(0)}`}
                    {!orderSubmitting && <ArrowUpRight size={16} />}
                  </button>
                </form>
                <p className="dialog-footnote">
                  {orderOffer.id ? 'We’ll contact you to confirm your order' : 'Order today · We’ll contact you to confirm'}
                </p>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}


type LiveDeliveryPoint = { latitude:number; longitude:number; accuracy:number; updatedAt:string };

function BuiltInDeliveryMap({location}:{location:LiveDeliveryPoint}) {
  const [zoom,setZoom]=useState(15);
  const [mapType,setMapType]=useState<'standard'|'humanitarian'>('standard');
  const latitude=Math.max(-85.0511,Math.min(85.0511,location.latitude));
  const n=2**zoom;
  const x=(location.longitude+180)/360*n;
  const latRad=latitude*Math.PI/180;
  const y=(1-Math.log(Math.tan(latRad)+1/Math.cos(latRad))/Math.PI)/2*n;
  const tileX=Math.floor(x), tileY=Math.floor(y);
  const offsetX=(x-tileX)*256, offsetY=(y-tileY)*256;
  const tiles=[] as {key:string;url:string;left:string;top:string}[];
  for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++){
    const tx=tileX+dx, ty=tileY+dy;
    if(ty<0||ty>=n) continue;
    const wrappedX=((tx%n)+n)%n;
    const base=mapType==='standard'?'https://tile.openstreetmap.org':'https://tile.openstreetmap.fr/hot';
    tiles.push({key:dx+':'+dy,url:base+'/'+zoom+'/'+wrappedX+'/'+ty+'.png',left:'calc(50% + '+(dx*256-offsetX)+'px)',top:'calc(50% + '+(dy*256-offsetY)+'px)'});
  }
  return <div className="gc-built-in-map" role="img" aria-label="Live map showing the delivery driver's current GPS position">
    <div className="gc-map-tiles">{tiles.map(tile=><img key={tile.key} src={tile.url} alt="" draggable={false} style={{position:'absolute',width:256,height:256,left:tile.left,top:tile.top}} />)}</div>
    <div className="gc-map-center"><span className="gc-map-pulse"/><span className="gc-map-pin"><MapPin size={25}/></span></div>
    <div className="gc-map-label">DRIVER LIVE LOCATION</div>
    <div className="gc-map-controls"><button type="button" aria-label="Zoom in" onClick={()=>setZoom(value=>Math.min(19,value+1))}>+</button><button type="button" aria-label="Zoom out" onClick={()=>setZoom(value=>Math.max(3,value-1))}>−</button><button type="button" aria-label="Switch map style" onClick={()=>setMapType(value=>value==='standard'?'humanitarian':'standard')}><Layers size={17}/></button></div>
    <div className="gc-map-attribution">© OpenStreetMap contributors</div>
  </div>;
}
function TrackPage() {
  const [orderId, setOrderId] = useState(new URLSearchParams(window.location.search).get('order') || '');
  const [phone, setPhone] = useState(new URLSearchParams(window.location.search).get('phone') || '');
  const [order, setOrder] = useState<{ id: string; itemName: string; flavour: string; quantity: number; totalRand: number; status: string; paymentStatus: string; sauceOption: string; createdAt: string; estimatedWaitMinutes: number | null; deliveryAddress?: string | null; deliveryType?: string } | null>(null);
  const [events, setEvents] = useState<{ event_type: string; message: string; created_at: string }[]>([]);
  const [deliveryLocation, setDeliveryLocation] = useState<{latitude:number;longitude:number;accuracy:number;updatedAt:string}|null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [locationNotice, setLocationNotice] = useState('');
  const lastKnownLocationUpdate = useRef<string | null>(null);
  const lastKnownOrder = useRef<{ status: string; paymentStatus: string } | null>(null);

  const loadOrder = async (silent = false) => {
    if (!orderId.trim() || !phone.trim()) return;
    if (!silent) setLoading(true);
    try {
      const result = await apiRequest<{ order: NonNullable<typeof order>; events: typeof events; deliveryLocation: typeof deliveryLocation }>(
        '/api/orders/track?id=' + encodeURIComponent(orderId.trim()) + '&phone=' + encodeURIComponent(phone.trim())
      );
      const previous = lastKnownOrder.current;
      if (previous && (result.order.status !== previous.status || result.order.paymentStatus !== previous.paymentStatus) && notificationsEnabled && 'Notification' in window && Notification.permission === 'granted') {
        const message = result.order.status !== previous.status
          ? 'Your order is now ' + result.order.status + '.'
          : 'Your payment is now ' + result.order.paymentStatus + '.';
        new Notification('Grill Craft order update', { body: message, tag: 'gc-order-' + result.order.id });
      }
      const incomingLocation = result.deliveryLocation;
      const previousLocationUpdate = lastKnownLocationUpdate.current;
      if (incomingLocation?.updatedAt && incomingLocation.updatedAt !== previousLocationUpdate) {
        const firstDriverFix = previousLocationUpdate === null;
        const notice = firstDriverFix
          ? 'Your driver has started sharing their live location. Open your order to see the map.'
          : 'Your driver location has just been updated.';
        setLocationNotice(notice);
        if (notificationsEnabled && 'Notification' in window && Notification.permission === 'granted') {
          const notification = new Notification('Grill Craft · Driver location', {
            body: notice,
            tag: 'gc-driver-location-' + result.order.id,
            renotify: true,
          });
          notification.onclick = () => { window.focus(); notification.close(); };
        }
        lastKnownLocationUpdate.current = incomingLocation.updatedAt;
      }
      lastKnownOrder.current = { status: result.order.status, paymentStatus: result.order.paymentStatus };
      setOrder(result.order);
      setEvents(result.events);
      setDeliveryLocation(incomingLocation);
      setError('');
    } catch (e) {
      if (!silent) setError(e instanceof Error ? e.message : 'Order could not be found.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (orderId && phone) void loadOrder();
  }, []);
  useEffect(() => {
    if (!order || !phone) return;
    const timer = window.setInterval(() => void loadOrder(true), 4000);
    return () => window.clearInterval(timer);
  }, [order?.id, phone, notificationsEnabled]);

  const enableNotifications = async () => {
    if (!('Notification' in window)) {
      setError('This browser does not support notifications.');
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationsEnabled(permission === 'granted');
    if (permission === 'granted') setLocationNotice('Notifications enabled. We will alert you when your driver first shares GPS and whenever their location updates.');
    if (permission !== 'granted') setError('Notifications were not enabled. Keep this page open to refresh your tracking manually.');
  };

  return (
    <main className="site-shell tracking-shell">
      <header className="site-header">
        <a className="brand" href="/" aria-label="Grill Craft home"><span className="brand-mark"><Flame /></span><span className="brand-type"><strong>GRILL CRAFT</strong><small>(PTY) LTD.</small></span></a>
        <nav className="header-nav"><a href="/">Home</a><a href="/#spread">Menu</a></nav>
      </header>
      <section className="tracking-page">
        <a className="gc-back-link" href="/">← Back to home</a>
        <p className="eyebrow">YOUR GRILL CRAFT ORDER</p>
        <h1>Track your <em>order.</em></h1>
        <p className="dialog-copy">Enter the order reference and the mobile number used at checkout.</p>
        <form className="order-form tracking-form" onSubmit={(event) => { event.preventDefault(); void loadOrder(); }}>
          <label>Order reference<input required value={orderId} onChange={(e) => setOrderId(e.target.value)} placeholder="Paste your order reference" /></label>
          <label>Mobile number<input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Your order mobile number" /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="dialog-done" type="submit" disabled={loading}>{loading ? 'Checking…' : 'Find my order'} <ArrowUpRight size={16} /></button>
        </form>
        {order && <section className="tracking-result" aria-live="polite">
          <div className="tracking-result-head"><div><p className="eyebrow">ORDER {order.id.slice(0, 8).toUpperCase()}</p><h2>{order.status.replaceAll('_', ' ')}</h2></div><span className="tracking-status">{order.paymentStatus.replaceAll('_', ' ')}</span></div>
          <p>{order.itemName} · {order.flavour} · Qty {order.quantity}</p>
          <p>{order.sauceOption === 'smothered' ? 'Smothered sauce for dipping' : 'No extra dipping sauce'}</p>
          {order.deliveryType === 'delivery' && <p><strong>Delivery address:</strong> {order.deliveryAddress || 'Address not recorded'}</p>}
          <p className="tracking-total">Total · R{order.totalRand.toFixed(2)}</p>
          <p className="gc-estimated-wait">{order.estimatedWaitMinutes ? 'Estimated wait: about ' + order.estimatedWaitMinutes + ' minutes' : 'Estimated wait will appear when the kitchen updates it.'}</p>
          {order.deliveryType === 'delivery' && !deliveryLocation && <section className="gc-live-delivery"><h3><MapPin size={18}/> Driver location</h3><p>The driver has not shared a GPS position yet. This section will update automatically as soon as live sharing starts.</p></section>}
          {locationNotice && <div className="gc-location-alert" role="status"><Bell size={17}/><span>{locationNotice}</span><button type="button" aria-label="Dismiss notification" onClick={()=>setLocationNotice('')}>×</button></div>}
          {deliveryLocation && <section className="gc-live-delivery"><div className="gc-live-map-heading"><div><p className="eyebrow">LIVE DELIVERY</p><h3><MapPin size={18}/> Driver on the way</h3></div><span className="gc-live-indicator"><i/> LIVE</span></div><BuiltInDeliveryMap location={deliveryLocation}/><div className="gc-live-map-meta"><span><strong>GPS updated</strong>{new Date(deliveryLocation.updatedAt).toLocaleTimeString('en-ZA')}</span><span><strong>Accuracy</strong>±{Math.round(deliveryLocation.accuracy)} m</span></div><p className="dialog-footnote">Your driver's position refreshes automatically while this page is open. Map data © OpenStreetMap contributors.</p></section>}
          <button className="text-order" type="button" onClick={enableNotifications}>Enable order notifications</button>
          <p className="dialog-footnote">This page checks for driver and order updates every 4 seconds while open. Allow notifications to receive browser alerts when your driver starts GPS sharing or updates their position.</p>
          <h3>Order updates</h3>
          <ol className="tracking-events">{events.map((event, index) => <li key={event.event_type + event.created_at + index}><strong>{event.message}</strong><time>{new Date(event.created_at).toLocaleString('en-ZA')}</time></li>)}</ol>
        </section>}
      </section>
      <footer className="site-footer"><a className="footer-brand" href="/">GRILL CRAFT <span>(PTY) LTD.</span></a><p>Flame-grilled chicken, made for sharing.</p><div className="footer-utility"><a href="/admin">Admin</a></div></footer>
    </main>
  );
}

function App() {
  return (
    <Switch>
      <Route path="/" component={PublicSite} />
      <Route path="/admin" component={AdminPage} />
      <Route path="/driver" component={DriverPage} />
      <Route path="/track" component={TrackPage} />
      <Route path="/account" component={AccountPage} />
      <Route path="/menu" component={MenuPage} />
      <Route path="/deals" component={DealsPage} />
      <Route path="/login" component={CustomerAuthPage} />
      <Route path="/register" component={CustomerAuthPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

export default App;
