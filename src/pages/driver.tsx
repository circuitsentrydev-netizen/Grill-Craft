import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { Flame, MapPin, Navigation, Square, Play } from 'lucide-react';

type Order = { id: string; customerName: string; itemName: string; status: string };
export default function DriverPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderId, setOrderId] = useState('');
  const [sharing, setSharing] = useState(false);
  const [message, setMessage] = useState('Sign in with the Grill Craft admin account, choose a delivery order, then start GPS sharing.');
  const [lastSent, setLastSent] = useState('');
  const watchId = useRef<number | null>(null);
  useEffect(() => {
    apiRequest<{orders:Order[]}>('/api/orders').then(r => setOrders(r.orders.filter(o => !['completed','cancelled'].includes(o.status)))).catch(e => setMessage(e instanceof Error ? e.message : 'Please sign in as staff.'));
    return () => { if (watchId.current !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId.current); };
  }, []);
  const start = () => {
    if (!orderId) { setMessage('Choose the order you are delivering.'); return; }
    if (!navigator.geolocation) { setMessage('This phone/browser does not support GPS location.'); return; }
    setMessage('Waiting for GPS permission and a location fix…');
    const id = navigator.geolocation.watchPosition(async position => {
      try {
        await apiRequest('/api/delivery/location', { method:'POST', body:JSON.stringify({orderId,latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy}) });
        setLastSent(new Date().toLocaleTimeString());
        setMessage('Your live location is being shared with the customer.');
      } catch (e) { setMessage(e instanceof Error ? e.message : 'Location could not be shared.'); }
    }, error => setMessage(error.message + ' — keep this page open and allow location access.'), {enableHighAccuracy:true, maximumAge:5000, timeout:20000});
    watchId.current = id; setSharing(true);
  };
  const stop = () => { if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current); watchId.current = null; setSharing(false); setMessage('Location sharing stopped.'); };
  return <main className="tracking-shell site-shell"><header className="site-header"><a className="brand" href="/"><span className="brand-mark"><Flame/></span><span className="brand-type"><strong>GRILL CRAFT</strong><small>DELIVERY DRIVER</small></span></a><nav className="header-nav"><a href="/admin">Admin</a></nav></header><section className="tracking-page"><p className="eyebrow">DRIVER GPS CONSOLE</p><h1>Share your <em>live location.</em></h1><p className="dialog-copy">Keep this page open during the delivery. Allow location access and keep your phone online. Customers tracking this order will see your latest position.</p><form className="order-form" onSubmit={e=>{e.preventDefault();sharing?stop():start();}}><label>Delivery order<select required value={orderId} onChange={e=>setOrderId(e.target.value)}><option value="">Choose an active order</option>{orders.map(o=><option key={o.id} value={o.id}>{o.id.slice(0,8).toUpperCase()} · {o.customerName} · {o.itemName}</option>)}</select></label><button className="dialog-done" type="submit" disabled={!sharing&&!orderId}>{sharing?<><Square size={16}/> Stop sharing</>:<><Play size={16}/> Start live GPS</>}</button></form><div className="tracking-result" aria-live="polite"><p><MapPin size={18}/> {message}</p>{lastSent&&<p className="gc-estimated-wait">Last GPS update sent: {lastSent}</p>}<p className="dialog-footnote">Location sharing uses your phone’s GPS. Keep the browser page open and prevent your phone from sleeping for the most reliable updates. Stop sharing when the delivery is complete.</p></div></section><footer className="site-footer"><a className="footer-brand" href="/">GRILL CRAFT <span>(PTY) LTD.</span></a><p>Delivery operations · <Navigation size={14}/></p></footer></main>;
}