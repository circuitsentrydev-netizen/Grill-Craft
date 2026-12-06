import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowDownUp,
  Check,
  CircleAlert,
  Flame,
  LogOut,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  X,
  Bell,
} from 'lucide-react';
import './admin.css';

type OrderStatus = 'new' | 'confirmed' | 'preparing' | 'ready' | 'completed' | 'cancelled';

type Order = {
  id: string;
  customerName: string;
  phone: string;
  itemName: string;
  flavour: string;
  quantity: number;
  totalRand: number;
  notes: string | null;
  status: OrderStatus;
  createdAt: string;
  estimatedWaitMinutes?: number | null;
  deliveryType?: string;
  deliveryAddress?: string | null;
  paymentStatus?: string;
};

type Deal = {
  id: string;
  title: string;
  description: string;
  priceRand: number;
  originalPriceRand: number | null;
  imageUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  createdAt: string;
};

type Admin = { email: string };
type AdminNotification = { id: string; orderId: string; type: string; message: string; createdAt: string; customerName: string; itemName: string; quantity: number; totalRand: number; status: string };
type MenuItem = { key: string; title: string; price: number; description: string; active: boolean };
type ManualOrderForm = { customerName: string; phone: string; itemName: string; unitPriceRand: string; quantity: string; flavour: string; paymentMethod: 'cash' | 'eft' | 'whatsapp'; notes: string };
type ApiMessage = { error?: string; message?: string };
type DealForm = {
  title: string;
  description: string;
  priceRand: string;
  originalPriceRand: string;
  imageUrl: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
};

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const statusLabels: Record<OrderStatus, string> = {
  new: 'New',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const emptyManualOrder: ManualOrderForm = { customerName: '', phone: '', itemName: '', unitPriceRand: '', quantity: '1', flavour: 'Mozambican Peri-Peri', paymentMethod: 'whatsapp', notes: '' };

const emptyDeal: DealForm = {
  title: '',
  description: '',
  priceRand: '',
  originalPriceRand: '',
  imageUrl: '',
  startsAt: '',
  endsAt: '',
  active: true,
};

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError('Could not reach Grill Craft. Check your connection and try again.', 0);
  }

  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new ApiError(
      'Admin tools are available on the Grill Craft Vercel website. Open https://grillscraftwenties.vercel.app/admin to manage orders.',
      response.status || 503,
    );
  }
  if (!response.ok) {
    let message = 'Something went wrong. Please try again.';
    try {
      const body = (await response.json()) as ApiMessage;
      message = body.error || body.message || message;
    } catch {
      // Keep the useful fallback message when the server has no JSON body.
    }
    throw new ApiError(message, response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function formatRand(value: number) {
  return `R${value.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time unavailable';
  return new Intl.DateTimeFormat('en-ZA', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function toIsoOrUndefined(value: string) {
  return value ? new Date(value).toISOString() : undefined;
}

function AdminPage() {
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginPending, setLoginPending] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [adminNotifications, setAdminNotifications] = useState<AdminNotification[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported');
  const knownAdminNotificationIds = useRef<Set<string> | null>(null);
  const [orderView, setOrderView] = useState<"cards" | "kanban">("cards");
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [reportData, setReportData] = useState<{summary: Record<string, number>; daily: {day:string;orders:number;revenue:number}[]}|null>(null);
  const [staffActivity, setStaffActivity] = useState<{id:string;orderId:string;actorEmail:string;action:string;createdAt:string}[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [savingMenuKey, setSavingMenuKey] = useState<string | null>(null);
  const [deletingMenuKey, setDeletingMenuKey] = useState<string | null>(null);
  const [addingMenuItem, setAddingMenuItem] = useState(false);
  const [newMenuItem, setNewMenuItem] = useState({ title: '', description: '', price: '50', active: true });
  const [spreadAvailable, setSpreadAvailable] = useState(true);
  const [availabilitySaving, setAvailabilitySaving] = useState(false);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [dealsLoading, setDealsLoading] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [dealsError, setDealsError] = useState('');
  const [dealForm, setDealForm] = useState<DealForm>(emptyDeal);
  const [manualOrder, setManualOrder] = useState<ManualOrderForm>(emptyManualOrder);
  const [manualOrderPending, setManualOrderPending] = useState(false);
  const [dealErrors, setDealErrors] = useState<Record<string, string>>({});
  const [dealPending, setDealPending] = useState(false);
  const [editingDealId, setEditingDealId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState<string | null>(null);
  const [togglingDeal, setTogglingDeal] = useState<string | null>(null);
  const [logoutPending, setLogoutPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeError, setNoticeError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const handleUnauthorized = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      setAdmin(null);
      setOrders([]);
      setDeals([]);
      setLoginPassword('');
      setLoginError('Your session has ended. Sign in again to continue.');
      return true;
    }
    return false;
  }, []);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError('');
    try {
      const result = await apiRequest<{ orders: Order[] }>('/api/orders');
      setOrders(result.orders);
    } catch (error) {
      if (!handleUnauthorized(error)) {
        setOrdersError(error instanceof Error ? error.message : 'Orders could not be loaded.');
      }
    } finally {
      setOrdersLoading(false);
    }
  }, [handleUnauthorized]);

  const loadManagement = useCallback(async () => {
    try {
      const [reports, activity] = await Promise.all([
        apiRequest<{summary: Record<string, number>; daily: {day:string;orders:number;revenue:number}[]}>('/api/admin/management?resource=reports'),
        apiRequest<{activity: {id:string;orderId:string;actorEmail:string;action:string;createdAt:string}[]}>('/api/admin/management?resource=activity'),
      ]);
      setReportData(reports);
      setStaffActivity(activity.activity);
    } catch (error) {
      if (!handleUnauthorized(error)) { setNotice(error instanceof Error ? error.message : 'Management reports could not be loaded.'); setNoticeError(true); }
    }
  }, [handleUnauthorized]);

  const updatePaymentStatus = async (order: Order, paymentStatus: string) => {
    if (paymentStatus === (order.paymentStatus || 'unpaid')) return;
    setSavingOrder(order.id);
    try {
      await apiRequest('/api/orders/' + encodeURIComponent(order.id), {method:'PATCH',body:JSON.stringify({paymentStatus})});
      setNotice('Payment for ' + order.customerName + ' marked ' + paymentStatus.replaceAll('_',' ') + '.');
      setNoticeError(false);
      await refreshLists();
    } catch (error) { if (!handleUnauthorized(error)) { setNotice(error instanceof Error ? error.message : 'Payment status could not be updated.'); setNoticeError(true); } }
    finally { setSavingOrder(null); }
  };

  const editOrder = async (order: Order) => {
    const customerName = window.prompt('Customer name:', order.customerName);
    if (customerName === null) return;
    const phone = window.prompt('Customer phone:', order.phone);
    if (phone === null) return;
    const itemName = window.prompt('Order item:', order.itemName);
    if (itemName === null) return;
    const quantityText = window.prompt('Quantity (1–20):', String(order.quantity));
    if (quantityText === null) return;
    const unitPriceText = window.prompt('Unit price in R:', String((order.totalRand / order.quantity).toFixed(2)));
    if (unitPriceText === null) return;
    const deliveryType = window.prompt('Enter delivery or pickup:', order.deliveryType || 'pickup');
    if (deliveryType === null) return;
    const deliveryAddress = deliveryType === 'delivery' ? window.prompt('Full delivery address:', order.deliveryAddress || '') : '';
    if (deliveryAddress === null) return;
    const quantity = Number(quantityText), unitPriceRand = Number(unitPriceText);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20 || !Number.isFinite(unitPriceRand) || unitPriceRand <= 0) {
      setNotice('Enter a valid quantity and unit price.'); setNoticeError(true); return;
    }
    setSavingOrder(order.id);
    try {
      await apiRequest('/api/orders/' + encodeURIComponent(order.id), {method:'PATCH',body:JSON.stringify({
        customerName:customerName.trim(),phone:phone.trim(),itemName:itemName.trim(),quantity,unitPriceRand,
        deliveryType,deliveryAddress,flavour:order.flavour,notes:order.notes || ''
      })});
      setNotice('Order details updated and recorded in staff activity.');
      setNoticeError(false);
      await refreshLists();
    } catch (error) { if (!handleUnauthorized(error)) { setNotice(error instanceof Error ? error.message : 'Order could not be edited.'); setNoticeError(true); } }
    finally { setSavingOrder(null); }
  };

  const printOrder = (order: Order, kind: 'receipt' | 'kitchen') => {
    const popup = window.open('', '_blank', 'width=420,height=720');
    if (!popup) { setNotice('Allow pop-ups to print this order.'); setNoticeError(true); return; }
    const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char] || char));
    const title = kind === 'receipt' ? 'CUSTOMER RECEIPT' : 'KITCHEN TICKET';
    popup.document.write('<!doctype html><html><head><title>' + title + '</title><style>body{font:15px Arial,sans-serif;padding:24px;color:#111}h1{text-align:center;font-size:22px}hr{border:0;border-top:1px dashed #777;margin:18px 0}.row{display:flex;justify-content:space-between;gap:12px;margin:9px 0}.big{font-size:20px;font-weight:bold}.muted{color:#555;font-size:12px}@media print{button{display:none}}</style></head><body><h1>GRILL CRAFT<br>' + title + '</h1><p class="muted">Order #' + esc(order.id) + ' · ' + esc(formatWhen(order.createdAt)) + '</p><hr><div class="row"><b>Customer</b><span>' + esc(order.customerName) + '</span></div><div class="row"><b>Phone</b><span>' + esc(order.phone) + '</span></div><div class="row"><b>Order</b><span>' + esc(order.quantity) + ' × ' + esc(order.itemName) + '</span></div><div class="row"><b>Flavour</b><span>' + esc(order.flavour) + '</span></div><div class="row"><b>Type</b><span>' + esc(order.deliveryType || 'pickup') + '</span></div>' + (order.deliveryType === 'delivery' ? '<p><b>Address:</b> ' + esc(order.deliveryAddress) + '</p>' : '') + (kind === 'kitchen' ? '<p><b>Notes:</b> ' + esc(order.notes || 'None') + '</p>' : '<div class="row big"><b>Total</b><span>' + esc(formatRand(order.totalRand)) + '</span></div><p>Payment: ' + esc(order.paymentStatus || 'unpaid') + '</p>') + '<hr><p class="muted">Thank you for choosing Grill Craft.</p><script>window.onload=()=>window.print()<\\/script></body></html>');
    popup.document.close();
  };

  const loadAdminNotifications = useCallback(async () => {
    try {
      const result = await apiRequest<{ notifications: AdminNotification[] }>('/api/admin/notifications');
      if (knownAdminNotificationIds.current) {
        const fresh = result.notifications.filter((item) => !knownAdminNotificationIds.current!.has(item.id));
        if (fresh.length > 0) {
          const newest = fresh[0];
          setNotice(newest.type === 'created'
            ? `New order from ${newest.customerName}: ${newest.itemName} × ${newest.quantity}.`
            : `Order update: ${newest.customerName} — ${newest.message}`);
          setNoticeError(false);
          if ('Notification' in window && Notification.permission === 'granted') {
            fresh.slice(0, 5).forEach((item) => new Notification(item.type === 'created' ? 'New Grill Craft order' : 'Grill Craft order update', {
              body: `${item.customerName} · ${item.itemName} × ${item.quantity} · R${Number(item.totalRand).toFixed(2)} — ${item.message}`,
              tag: `admin-${item.id}`,
            }));
          }
        }
      }
      knownAdminNotificationIds.current = new Set(result.notifications.map((item) => item.id));
      setAdminNotifications(result.notifications);
    } catch (error) {
      if (!handleUnauthorized(error)) {
        setNotice(error instanceof Error ? error.message : 'Admin notifications could not be loaded.');
        setNoticeError(true);
      }
    }
  }, [handleUnauthorized]);

  const enableAdminNotifications = async () => {
    if (!('Notification' in window)) { setNotificationPermission('unsupported'); return; }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
  };

  const loadDeals = useCallback(async () => {
    setDealsLoading(true);
    setDealsError('');
    try {
      const result = await apiRequest<{ deals: Deal[] }>('/api/admin/deals');
      setDeals(result.deals);
    } catch (error) {
      if (!handleUnauthorized(error)) {
        setDealsError(error instanceof Error ? error.message : 'Offers could not be loaded.');
      }
    } finally {
      setDealsLoading(false);
    }
  }, [handleUnauthorized]);

  const loadMenu = useCallback(async () => {
    try {
      const result = await apiRequest<{ items: MenuItem[] }>('/api/menu?admin=1');
      setMenuItems(result.items);
    } catch (error) {
      if (!handleUnauthorized(error)) { setNotice(error instanceof Error ? error.message : 'Menu could not be loaded.'); setNoticeError(true); }
    }
  }, [handleUnauthorized]);

  const saveMenuItem = async (item: MenuItem) => {
    setSavingMenuKey(item.key); setNotice(''); setNoticeError(false);
    try { await apiRequest<{ item: MenuItem }>('/api/menu', { method: 'PATCH', body: JSON.stringify(item) }); setNotice(item.active ? 'Menu item updated and visible to customers.' : 'Menu item updated and hidden from customers.'); await loadMenu(); }
    catch (error) { if (!handleUnauthorized(error)) { setNotice(error instanceof Error ? error.message : 'Menu item could not be saved.'); setNoticeError(true); } }
    finally { setSavingMenuKey(null); }
  };
  const createMenuItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setAddingMenuItem(true); setNotice(''); setNoticeError(false);
    try { await apiRequest<{ item: MenuItem }>('/api/menu',{method:'POST',body:JSON.stringify({...newMenuItem,price:Number(newMenuItem.price)})}); setNewMenuItem({title:'',description:'',price:'50',active:true}); setNotice('New menu item added and saved.'); await loadMenu(); }
    catch(error){if(!handleUnauthorized(error)){setNotice(error instanceof Error?error.message:'Menu item could not be added.');setNoticeError(true);}}
    finally{setAddingMenuItem(false);}
  };
  const deleteMenuItem = async (item:MenuItem) => {
    if(!window.confirm(`Permanently delete "${item.title}" from the menu? This cannot be undone.`)) return;
    setDeletingMenuKey(item.key);setNotice('');setNoticeError(false);
    try{await apiRequest<{success:boolean}>('/api/menu',{method:'DELETE',body:JSON.stringify({key:item.key})});setMenuItems(current=>current.filter(row=>row.key!==item.key));setNotice(`"${item.title}" has been deleted.`);}
    catch(error){if(!handleUnauthorized(error)){setNotice(error instanceof Error?error.message:'Menu item could not be deleted.');setNoticeError(true);}}
    finally{setDeletingMenuKey(null);}
  };

  const loadAvailability = useCallback(async () => {
    try {
      const result = await apiRequest<{ saturdaySpreadAvailable: boolean }>('/api/availability');
      setSpreadAvailable(result.saturdaySpreadAvailable);
    } catch (error) {
      if (!handleUnauthorized(error)) setNotice(error instanceof Error ? error.message : 'Availability could not be loaded.');
    }
  }, [handleUnauthorized]);

  const refreshLists = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadOrders(), loadDeals(), loadAvailability(), loadMenu(), loadAdminNotifications(), loadManagement()]);
    setRefreshing(false);
  }, [loadAdminNotifications, loadAvailability, loadDeals, loadMenu, loadOrders, loadManagement]);

  const updateAvailability = async (available: boolean) => {
    setAvailabilitySaving(true);
    setNotice('');
    setNoticeError(false);
    try {
      const result = await apiRequest<{ saturdaySpreadAvailable: boolean }>('/api/availability', { method: 'PATCH', body: JSON.stringify({ saturdaySpreadAvailable: available }) });
      setSpreadAvailable(result.saturdaySpreadAvailable);
      setNotice(available ? 'Saturday Spread is now available to order today.' : 'Saturday Spread ordering has been paused on the front page.');
    } catch (error) {
      if (!handleUnauthorized(error)) { setNotice(error instanceof Error ? error.message : 'Availability could not be updated.'); setNoticeError(true); }
    } finally { setAvailabilitySaving(false); }
  };

  useEffect(() => {
    let mounted = true;
    apiRequest<{ admin: Admin }>('/api/admin/session')
      .then((result) => {
        if (mounted) setAdmin(result.admin);
      })
      .catch((error: unknown) => {
        if (mounted && !(error instanceof ApiError && error.status === 401)) {
          setLoginError(error instanceof Error ? error.message : 'Could not check your session.');
        }
      })
      .finally(() => {
        if (mounted) setSessionLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!admin) return;
    void refreshLists();
    const timer = window.setInterval(() => {
      void Promise.all([loadOrders(), loadDeals(), loadMenu(), loadAdminNotifications(), loadManagement()]);
    }, 12000);
    return () => window.clearInterval(timer);
  }, [admin, loadAdminNotifications, loadDeals, loadMenu, loadOrders, loadManagement, refreshLists]);

  const activeOrders = useMemo(
    () => orders.filter((order) => !['completed', 'cancelled'].includes(order.status)),
    [orders],
  );
  const filteredOrders = useMemo(() => orders.filter((order) => {
    const query = orderSearch.trim().toLowerCase();
    const matchesStatus = orderStatusFilter === 'all' || order.status === orderStatusFilter;
    const searchable = [order.id, order.customerName, order.phone, order.itemName, order.deliveryAddress || ''].join(' ').toLowerCase();
    return matchesStatus && (!query || searchable.includes(query));
  }), [orders, orderSearch, orderStatusFilter]);

  const publishedDeals = useMemo(() => deals.filter((deal) => deal.active).length, [deals]);

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginError('');
    if (!loginEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginEmail.trim())) {
      setLoginError('Enter a valid email address.');
      return;
    }
    if (!loginPassword) {
      setLoginError('Enter your password.');
      return;
    }
    setLoginPending(true);
    try {
      const result = await apiRequest<{ admin: Admin }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      setAdmin(result.admin);
      setLoginPassword('');
      setLoginError('');
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Sign in failed. Try again.');
    } finally {
      setLoginPending(false);
    }
  };

  const handleLogout = async () => {
    setLogoutPending(true);
    try {
      await apiRequest<{ success: true }>('/api/admin/logout', { method: 'POST' });
      setAdmin(null);
      setOrders([]);
      setDeals([]);
      setNotice('');
      setNoticeError(false);
      setLoginError('');
      setLoginPassword('');
      setLoginEmail('');
    } catch (error) {
      if (!handleUnauthorized(error)) {
        setNotice(error instanceof Error ? error.message : 'Could not sign out.');
        setNoticeError(true);
      }
    } finally {
      setLogoutPending(false);
    }
  };

  const updateEstimatedWait = async (order: Order) => {
    const raw = window.prompt('Estimated waiting time in minutes (0 clears the estimate):', String(order.estimatedWaitMinutes ?? 0));
    if (raw === null) return;
    const minutes = Number(raw);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 600) { setNotice('Enter a whole number between 0 and 600 minutes.'); setNoticeError(true); return; }
    setSavingOrder(order.id);
    try {
      await apiRequest('/api/orders/' + encodeURIComponent(order.id), { method: 'PATCH', body: JSON.stringify({ estimatedWaitMinutes: minutes }) });
      setNotice(minutes ? 'Estimated wait updated to ' + minutes + ' minutes.' : 'Estimated wait cleared.');
      await refreshLists();
    } catch (error) { if (!handleUnauthorized(error)) { setNotice(error instanceof Error ? error.message : 'Waiting time could not be saved.'); setNoticeError(true); } }
    finally { setSavingOrder(null); }
  };

  const updateOrderStatus = async (order: Order, status: OrderStatus) => {
    if (status === order.status) return;
    setSavingOrder(order.id);
    setNotice('');
    setNoticeError(false);
    try {
      await apiRequest<{ order: Order }>(`/api/orders/${encodeURIComponent(order.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(`Order for ${order.customerName} marked ${statusLabels[status].toLowerCase()}.`);
      await refreshLists();
    } catch (error) {
      if (!handleUnauthorized(error)) {
        setNotice(error instanceof Error ? error.message : 'Order status could not be changed.');
        setNoticeError(true);
      }
    } finally {
      setSavingOrder(null);
    }
  };

  const handleManualOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice('');
    setNoticeError(false);
    setManualOrderPending(true);
    try {
      await apiRequest<{ order: Order }>('/api/admin/orders', {
        method: 'POST',
        body: JSON.stringify({
          ...manualOrder,
          quantity: Number(manualOrder.quantity),
          unitPriceRand: Number(manualOrder.unitPriceRand),
        }),
      });
      setManualOrder(emptyManualOrder);
      setNotice('Order added to the order rail.');
      await refreshLists();
    } catch (error) {
      if (!handleUnauthorized(error)) {
        setNotice(error instanceof Error ? error.message : 'Order could not be added.');
        setNoticeError(true);
      }
    } finally {
      setManualOrderPending(false);
    }
  };

  const validateDeal = () => {
    const errors: Record<string, string> = {};
    if (!dealForm.title.trim()) errors.title = 'Add a clear offer title.';
    else if (dealForm.title.trim().length > 80) errors.title = 'Keep the title under 80 characters.';
    if (!dealForm.description.trim()) errors.description = 'Add a short description.';
    else if (dealForm.description.trim().length > 400) errors.description = 'Keep the description under 400 characters.';
    const price = Number(dealForm.priceRand);
    if (!dealForm.priceRand || !Number.isFinite(price) || price <= 0) errors.priceRand = 'Enter a price greater than R0.';
    if (dealForm.originalPriceRand) {
      const original = Number(dealForm.originalPriceRand);
      if (!Number.isFinite(original) || original <= 0) errors.originalPriceRand = 'Enter a valid original price.';
      else if (Number.isFinite(price) && original <= price) errors.originalPriceRand = 'Original price must be higher than the offer price.';
    }
    if (dealForm.imageUrl) {
      try {
        const url = new URL(dealForm.imageUrl);
        if (url.protocol !== 'https:') errors.imageUrl = 'Use an https image link.';
      } catch {
        errors.imageUrl = 'Enter a valid image URL.';
      }
    }
    if (dealForm.startsAt && dealForm.endsAt && new Date(dealForm.endsAt) <= new Date(dealForm.startsAt)) {
      errors.endsAt = 'The end date must be after the start date.';
    }
    if (dealForm.startsAt && Number.isNaN(new Date(dealForm.startsAt).getTime())) errors.startsAt = 'Choose a valid start date.';
    if (dealForm.endsAt && Number.isNaN(new Date(dealForm.endsAt).getTime())) errors.endsAt = 'Choose a valid end date.';
    setDealErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreateDeal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice('');
    setNoticeError(false);
    if (!validateDeal()) return;
    setDealPending(true);
    const payload = {
      title: dealForm.title.trim(),
      description: dealForm.description.trim(),
      priceRand: Number(dealForm.priceRand),
      originalPriceRand: dealForm.originalPriceRand ? Number(dealForm.originalPriceRand) : null,
      imageUrl: dealForm.imageUrl.trim() || null,
      startsAt: dealForm.startsAt ? toIsoOrUndefined(dealForm.startsAt) : null,
      endsAt: dealForm.endsAt ? toIsoOrUndefined(dealForm.endsAt) : null,
      active: dealForm.active,
    };
    try {
      await apiRequest<{ deal: Deal }>(editingDealId ? `/api/deals/${encodeURIComponent(editingDealId)}` : '/api/deals', {
        method: editingDealId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      setDealForm(emptyDeal);
      setDealErrors({});
      setNotice(editingDealId ? 'Offer updated. Your customer pages are up to date.' : 'Offer created. Your front page is up to date.');
      setEditingDealId(null);
      await refreshLists();
    } catch (error) {
      if (!handleUnauthorized(error)) {
        setNotice(error instanceof Error ? error.message : 'Offer could not be created.');
        setNoticeError(true);
      }
    } finally {
      setDealPending(false);
    }
  };

  const toggleDeal = async (deal: Deal) => {
    setTogglingDeal(deal.id);
    setNotice('');
    setNoticeError(false);
    try {
      await apiRequest<{ deal: Deal }>(`/api/deals/${encodeURIComponent(deal.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !deal.active }),
      });
      setNotice(`Offer ${deal.active ? 'unpublished' : 'published'} successfully.`);
      await refreshLists();
    } catch (error) {
      if (!handleUnauthorized(error)) {
        setNotice(error instanceof Error ? error.message : 'Offer publication could not be changed.');
        setNoticeError(true);
      }
    } finally {
      setTogglingDeal(null);
    }
  };


  const renderOrderCard = (order: Order) => (
    <article className={`gc-order-row status-${order.status}`} key={order.id} data-testid={`card-order-${order.id}`}>
      <div className="gc-order-main">
        <div className="gc-order-person">
          <span className="gc-order-initial" aria-hidden="true">{order.customerName.trim().charAt(0).toUpperCase() || 'G'}</span>
          <div><strong data-testid={`text-order-customer-${order.id}`}>{order.customerName}</strong><small>{order.phone}</small></div>
        </div>
        <div className="gc-order-details">
          <span>{order.quantity} × {order.itemName} · {order.flavour}</span>
          <small className="gc-order-note"><strong>{order.deliveryType === 'delivery' ? 'DELIVERY' : 'PICKUP / COLLECTION'}</strong>{order.deliveryType === 'delivery' && order.deliveryAddress ? ' · ' + order.deliveryAddress : ''}</small>
          {order.notes && <small className="gc-order-note">“{order.notes}”</small>}
        </div>
        <div className="gc-order-total"><strong>{formatRand(order.totalRand)}</strong><small>{formatWhen(order.createdAt)}</small></div>
      </div>
      <div className="gc-order-actions">
        <span className={`gc-status-pill status-${order.status}`} data-testid={`status-order-${order.id}`}>{statusLabels[order.status]}</span>
        <label className="gc-order-estimate">Payment
          <select aria-label={'Payment status for '+order.customerName} value={order.paymentStatus || 'unpaid'} disabled={savingOrder===order.id} onChange={event=>void updatePaymentStatus(order,event.target.value)}>
            <option value="unpaid">Unpaid</option><option value="awaiting_verification">Awaiting verification</option><option value="paid">Paid</option>
          </select>
        </label>
        <span className="gc-order-estimate">{order.estimatedWaitMinutes ? 'Wait: ' + order.estimatedWaitMinutes + ' min' : 'Wait not set'}</span>
        <button type="button" className="gc-text-button" onClick={()=>void editOrder(order)}>Edit order</button>
        <button type="button" className="gc-text-button" onClick={()=>printOrder(order,'receipt')}>Print receipt</button>
        <button type="button" className="gc-text-button" onClick={()=>printOrder(order,'kitchen')}>Kitchen ticket</button>
        <button type="button" className="gc-text-button" onClick={() => void updateEstimatedWait(order)}>Set wait time</button>
        <label className="gc-sr-only" htmlFor={`status-${order.id}`}>Change status for {order.customerName}</label>
        <select id={`status-${order.id}`} value={order.status} disabled={savingOrder === order.id} onChange={(event) => void updateOrderStatus(order, event.target.value as OrderStatus)} data-testid={`select-order-status-${order.id}`}>
          {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {savingOrder === order.id && <span className="gc-saving-label" role="status">Saving</span>}
      </div>
    </article>
  );

  if (sessionLoading) {
    return (
      <main className="gc-admin gc-admin-auth" aria-busy="true">
        <div className="gc-auth-card gc-skeleton" aria-label="Checking sign-in status">
          <span className="gc-skeleton-mark" />
          <span className="gc-skeleton-line gc-skeleton-long" />
          <span className="gc-skeleton-line" />
          <span className="gc-skeleton-block" />
        </div>
      </main>
    );
  }

  if (!admin) {
    return (
      <main className="gc-admin gc-admin-auth">
        <section className="gc-auth-card" aria-labelledby="gc-login-title">
          <div className="gc-brand-lockup">
            <span className="gc-brand-mark"><Flame size={24} aria-hidden="true" /></span>
            <span><strong>GRILL CRAFT</strong><small>OWNER’S COUNTER</small></span>
          </div>
          <p className="gc-kicker">A good day starts here</p>
          <h1 id="gc-login-title">Back of<br /><em>house.</em></h1>
          <p className="gc-auth-copy">Sign in to keep the orders moving and the specials fresh.</p>
          <form className="gc-login-form" onSubmit={handleLogin} noValidate>
            <label htmlFor="gc-login-email">Email address</label>
            <input
              id="gc-login-email"
              type="text"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="username"
              value={loginEmail}
              onChange={(event) => setLoginEmail(event.target.value)}
              placeholder="Enter your admin email"
              data-testid="input-login-email"
              required
            />
            <label htmlFor="gc-login-password">Password</label>
            <input
              id="gc-login-password"
              type="password"
              autoComplete="current-password"
              value={loginPassword}
              onChange={(event) => setLoginPassword(event.target.value)}
              placeholder="Your password"
              data-testid="input-login-password"
              required
            />
            {loginError && <p className="gc-form-alert" role="alert" data-testid="status-login-error"><CircleAlert size={16} />{loginError}</p>}
            <button className="gc-button gc-button-primary gc-login-submit" type="submit" disabled={loginPending} data-testid="button-login">
              {loginPending ? <><span className="gc-button-pulse" />Checking credentials</> : <>Enter the counter <ArrowDownUp size={16} aria-hidden="true" /></>}
            </button>
          </form>
          <p className="gc-auth-foot">One kitchen. One owner account. Keep it close.</p>
        </section>
        <div className="gc-auth-side" aria-hidden="true">
          <div className="gc-auth-side-ring" />
          <span>FIRE<br />FLAVOUR<br />FAMILY</span>
          <small>GRILL CRAFT · (PTY) LTD.</small>
        </div>
      </main>
    );
  }

  return (
    <main className="gc-admin gc-admin-console">
      <header className="gc-topbar">
        <div className="gc-brand-lockup">
          <span className="gc-brand-mark"><Flame size={23} aria-hidden="true" /></span>
          <span><strong>GRILL CRAFT</strong><small>OWNER’S COUNTER</small></span>
        </div>
        <div className="gc-topbar-right">
          <a className="gc-signout" href="/driver">Driver GPS</a>
          <button className="gc-admin-notification-button" type="button" onClick={() => setNotificationsOpen((open) => !open)} aria-expanded={notificationsOpen} aria-label={`Notifications, ${adminNotifications.length} recent updates`}>
            <Bell size={17} aria-hidden="true" /><span>Notifications</span>{adminNotifications.filter((item) => item.type === 'created').length > 0 && <b>{adminNotifications.filter((item) => item.type === 'created').length}</b>}
          </button>
          <span className="gc-live-indicator"><i /> Counter open</span>
          <span className="gc-account-email">{admin.email}</span>
          <button className="gc-signout" onClick={handleLogout} disabled={logoutPending} data-testid="button-logout">
            <LogOut size={15} aria-hidden="true" /><span>{logoutPending ? 'Signing out' : 'Sign out'}</span>
          </button>
        </div>
      </header>

      {notificationsOpen && (
        <section className="gc-admin-notifications" aria-label="Recent order notifications">
          <div className="gc-admin-notifications-head">
            <div><p className="gc-section-index">LIVE ORDER ACTIVITY</p><h2>Notifications</h2></div>
            <div className="gc-admin-notifications-actions">
              <button type="button" className="gc-text-button" onClick={() => void enableAdminNotifications()} disabled={notificationPermission === 'granted' || notificationPermission === 'unsupported'}>{notificationPermission === 'granted' ? 'Desktop alerts enabled' : notificationPermission === 'denied' ? 'Alerts blocked in browser' : 'Enable desktop alerts'}</button>
              <button type="button" className="gc-icon-refresh" aria-label="Close notifications" onClick={() => setNotificationsOpen(false)}><X size={16}/></button>
            </div>
          </div>
          {adminNotifications.length === 0 ? <p className="gc-admin-notification-empty">No order activity yet. New customer orders and status changes will appear here.</p> : <div className="gc-admin-notification-list">{adminNotifications.slice(0,12).map((item) => <article className="gc-admin-notification-item" key={item.id}><span className={item.type === 'created' ? 'is-new' : ''}><Bell size={15}/></span><div><strong>{item.type === 'created' ? 'New customer order' : 'Order status update'}</strong><p>{item.customerName} · {item.itemName} × {item.quantity} · R{Number(item.totalRand).toFixed(2)}</p><small>{item.message} · {new Date(item.createdAt).toLocaleString('en-ZA')}</small></div></article>)}</div>}
        </section>
      )}
      <div className="gc-dashboard">
        <section className="gc-page-heading">
          <div>
            <p className="gc-kicker"><span /> The owner’s counter</p>
            <h1>Good morning.<br /><em>Let’s get cooking.</em></h1>
            <p className="gc-heading-note">Your orders, your offers. All in one place.</p>
          </div>
          <div className="gc-heading-actions">
            <div className="gc-date-stamp"><span>TODAY AT THE COUNTER</span><strong>{new Intl.DateTimeFormat('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</strong></div>
            <button className="gc-button gc-button-quiet" onClick={() => void refreshLists()} disabled={refreshing} data-testid="button-refresh">
              <RefreshCw size={15} className={refreshing ? 'gc-spinning' : ''} aria-hidden="true" /> Refresh
            </button>
          </div>
        </section>

        {notice && (
          <div className={`gc-notice${noticeError ? ' is-error' : ''}`} role={noticeError ? 'alert' : 'status'} data-testid="status-admin-notice">
            {noticeError ? <CircleAlert size={16} /> : <Check size={16} />}
            <span>{notice}</span>
            <button aria-label="Dismiss message" onClick={() => { setNotice(''); setNoticeError(false); }} data-testid="button-dismiss-notice"><X size={15} /></button>
          </div>
        )}

        <section className="gc-summary-strip" aria-label="Counter summary">
          <div className="gc-summary-cell">
            <span className="gc-summary-label">Orders in motion</span>
            <strong data-testid="text-active-orders">{activeOrders.length.toString().padStart(2, '0')}</strong>
            <small>Not yet completed</small>
          </div>
          <div className="gc-summary-cell gc-summary-cell-accent">
            <span className="gc-summary-label">New orders</span>
            <strong data-testid="text-new-orders">{orders.filter((order) => order.status === 'new').length.toString().padStart(2, '0')}</strong>
            <small>Ready for your attention</small>
          </div>
          <div className="gc-summary-cell">
            <span className="gc-summary-label">Live on the front page</span>
            <strong data-testid="text-published-deals">{publishedDeals.toString().padStart(2, '0')}</strong>
            <small>Published offers</small>
          </div>
          <div className="gc-summary-aside"><Flame size={19} aria-hidden="true" /><span>Made over<br />real fire.</span></div>
        </section>

        {reportData && <section className="gc-summary-strip" aria-label="Sales overview">
          <div className="gc-summary-cell"><span className="gc-summary-label">Today's revenue</span><strong>{formatRand(Number(reportData.summary.todayRevenue||0))}</strong><small>{reportData.summary.todayOrders||0} orders today</small></div>
          <div className="gc-summary-cell"><span className="gc-summary-label">All-time revenue</span><strong>{formatRand(Number(reportData.summary.allRevenue||0))}</strong><small>{reportData.summary.totalOrders||0} total orders</small></div>
          <div className="gc-summary-cell"><span className="gc-summary-label">Payments to verify</span><strong>{reportData.summary.awaitingPayments||0}</strong><small>{reportData.summary.unpaidOrders||0} unpaid · {reportData.summary.paidOrders||0} paid</small></div>
          <div className="gc-summary-cell"><span className="gc-summary-label">Completed today</span><strong>{reportData.summary.completedToday||0}</strong><small>Orders fulfilled</small></div>
        </section>}
        {reportData && <section className="gc-panel" style={{marginBottom:20,padding:20}}>
          <div className="gc-panel-heading"><div><p className="gc-section-index">05 / BUSINESS PERFORMANCE</p><h2>Daily sales · last 14 days</h2></div></div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:10}}>
            {reportData.daily.map(day=><div key={day.day} style={{padding:12,border:'1px solid rgba(255,255,255,.12)',borderRadius:10}}><strong>{formatRand(Number(day.revenue))}</strong><small style={{display:'block',opacity:.7}}>{day.orders} orders · {day.day}</small></div>)}
          </div>
        </section>}
        <section className="gc-panel" style={{marginBottom:20,padding:20}}>
          <div className="gc-panel-heading"><div><p className="gc-section-index">06 / STAFF ACCOUNTABILITY</p><h2>Staff activity history</h2><p>Order changes, payment updates and the admin account responsible.</p></div></div>
          {staffActivity.length===0?<p>No staff changes recorded yet.</p>:<div className="gc-notification-list">{staffActivity.slice(0,30).map(item=><article className="gc-admin-notification-item" key={item.id}><div><strong>Order #{item.orderId.slice(0,8).toUpperCase()}</strong><p>{item.action}</p><small>{item.actorEmail} · {formatWhen(item.createdAt)}</small></div></article>)}</div>}
        </section>

        <div className="gc-workspace">
          <section className="gc-panel gc-orders-panel" aria-labelledby="gc-orders-title">
            <div className="gc-panel-heading">
              <div>
                <p className="gc-section-index">01 / INCOMING</p>
                <h2 id="gc-orders-title">The order rail<span className="gc-title-count">{filteredOrders.length}</span></h2>
                <p>Every order, from first hello to ready to collect.</p>
              </div>
              <div className="gc-panel-tools">
                <div className="gc-order-view-switch" role="group" aria-label="Order layout">
                  <button type="button" aria-pressed={orderView === "cards"} onClick={() => setOrderView("cards")}>Cards</button>
                  <button type="button" aria-pressed={orderView === "kanban"} onClick={() => setOrderView("kanban")}>Kanban</button>
                </div>
                <button className="gc-icon-refresh" aria-label="Refresh orders" onClick={() => void loadOrders()} disabled={ordersLoading} data-testid="button-refresh-orders">
                  <RefreshCw size={16} className={ordersLoading ? 'gc-spinning' : ''} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="gc-order-filters" style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(150px,220px)',gap:10,margin:'14px 0'}}>
              <input aria-label="Search orders" value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} placeholder="Search customer, phone, item or order ID" style={{minWidth:0,width:'100%',padding:'12px 14px',borderRadius:8,border:'1px solid rgba(255,255,255,.16)',background:'rgba(0,0,0,.18)',color:'inherit'}} />
              <select aria-label="Filter orders by status" value={orderStatusFilter} onChange={(event) => setOrderStatusFilter(event.target.value as 'all' | OrderStatus)} style={{width:'100%',padding:12,borderRadius:8,border:'1px solid rgba(255,255,255,.16)',background:'rgba(0,0,0,.18)',color:'inherit'}}>
                <option value="all">All statuses</option>
                {Object.entries(statusLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            {ordersError ? (
              <div className="gc-state gc-state-error" role="alert" data-testid="status-orders-error">
                <CircleAlert size={21} />
                <strong>Orders didn’t come through.</strong>
                <span>{ordersError}</span>
                <button className="gc-text-button" onClick={() => void loadOrders()} data-testid="button-retry-orders">Try again</button>
              </div>
            ) : ordersLoading && filteredOrders.length === 0 ? (
              <div className="gc-order-skeletons" aria-label="Loading orders" aria-busy="true">
                {[1, 2, 3].map((item) => <div className="gc-order-skeleton" key={item}><i /><span /><span /></div>)}
              </div>
            ) : orders.length === 0 ? (
              <div className="gc-state gc-state-empty" data-testid="status-orders-empty">
                <span className="gc-empty-mark"><Flame size={22} /></span>
                <strong>No orders on the rail.</strong>
                <span>When a customer places an order, it’ll show up here.</span>
              </div>
            ) : (
              orderView === "cards" ? (
                <div className="gc-order-list gc-order-grid" aria-live="polite">
                  {filteredOrders.map(renderOrderCard)}
                </div>
              ) : (
                <div className="gc-kanban-board" aria-live="polite">
                  {(["new", "confirmed", "preparing", "ready", "completed", "cancelled"] as OrderStatus[]).map((status) => {
                    const columnOrders = filteredOrders.filter((order) => order.status === status);
                    return <section className="gc-kanban-column" key={status} aria-label={statusLabels[status] + " orders"}>
                      <div className="gc-kanban-heading">{statusLabels[status]} <span>{columnOrders.length.toString().padStart(2, "0")}</span></div>
                      {columnOrders.length ? columnOrders.map(renderOrderCard) : <p className="gc-kanban-empty">No orders here</p>}
                    </section>;
                  })}
                </div>
              )
            )}
          </section>

          <aside className="gc-side-column">
            <section className="gc-panel gc-deal-form-panel" aria-labelledby="gc-manual-order-title">
              <div className="gc-panel-heading gc-deal-heading">
                <div>
                  <p className="gc-section-index">02 / COUNTER ENTRY</p>
                  <h2 id="gc-manual-order-title">Add an order</h2>
                  <p>Record phone, WhatsApp and walk-in orders here.</p>
                </div>
                <span className="gc-deal-icon"><Plus size={19} aria-hidden="true" /></span>
              </div>
              <form className="gc-deal-form" onSubmit={handleManualOrder}>
                <div className="gc-field">
                  <label htmlFor="manual-customer">Customer name</label>
                  <input id="manual-customer" required maxLength={100} value={manualOrder.customerName} onChange={(event) => setManualOrder({ ...manualOrder, customerName: event.target.value })} />
                </div>
                <div className="gc-field">
                  <label htmlFor="manual-phone">Phone number</label>
                  <input id="manual-phone" required type="tel" maxLength={32} value={manualOrder.phone} onChange={(event) => setManualOrder({ ...manualOrder, phone: event.target.value })} />
                </div>
                <div className="gc-field">
                  <label htmlFor="manual-item">Item ordered</label>
                  <input id="manual-item" required maxLength={100} value={manualOrder.itemName} onChange={(event) => setManualOrder({ ...manualOrder, itemName: event.target.value })} placeholder="e.g. Whole Chicken" />
                </div>
                <div className="gc-field-row">
                  <div className="gc-field">
                    <label htmlFor="manual-price">Unit price (R)</label>
                    <input id="manual-price" required type="number" min="0.01" step="0.01" value={manualOrder.unitPriceRand} onChange={(event) => setManualOrder({ ...manualOrder, unitPriceRand: event.target.value })} />
                  </div>
                  <div className="gc-field">
                    <label htmlFor="manual-quantity">Quantity</label>
                    <input id="manual-quantity" required type="number" min="1" max="20" step="1" value={manualOrder.quantity} onChange={(event) => setManualOrder({ ...manualOrder, quantity: event.target.value })} />
                  </div>
                </div>
                <div className="gc-field-row">
                  <div className="gc-field">
                    <label htmlFor="manual-flavour">Flavour</label>
                    <select id="manual-flavour" value={manualOrder.flavour} onChange={(event) => setManualOrder({ ...manualOrder, flavour: event.target.value })}>
                      <option>Mozambican Peri-Peri</option><option>Moroccan</option>
                    </select>
                  </div>
                  <div className="gc-field">
                    <label htmlFor="manual-payment">Payment method</label>
                    <select id="manual-payment" value={manualOrder.paymentMethod} onChange={(event) => setManualOrder({ ...manualOrder, paymentMethod: event.target.value as ManualOrderForm['paymentMethod'] })}>
                      <option value="whatsapp">WhatsApp</option><option value="cash">Cash</option><option value="eft">EFT</option>
                    </select>
                  </div>
                </div>
                <div className="gc-field">
                  <label htmlFor="manual-notes">Order notes</label>
                  <textarea id="manual-notes" rows={2} maxLength={1000} value={manualOrder.notes} onChange={(event) => setManualOrder({ ...manualOrder, notes: event.target.value })} />
                </div>
                <button className="gc-button gc-button-primary gc-create-button" type="submit" disabled={manualOrderPending}>
                  {manualOrderPending ? 'Adding order…' : <><Plus size={17} /> Add to order rail</>}
                </button>
              </form>
            </section>


            <section className="gc-panel gc-deal-form-panel" aria-labelledby="gc-availability-title">
              <div className="gc-panel-heading gc-deal-heading">
                <div><p className="gc-section-index">03 / MENU CONTROL</p><h2 id="gc-availability-title">Saturday Spread</h2><p>Control whether customers can order this special today.</p></div>
                <span className="gc-deal-icon"><Flame size={19} aria-hidden="true" /></span>
              </div>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,padding:"12px 0"}}>
                <div><strong>{spreadAvailable ? "Available to order" : "Currently unavailable"}</strong><small style={{display:"block",opacity:.7,marginTop:5}}>{spreadAvailable ? "The order button is live on the customer website." : "Customers cannot submit a Saturday Spread order."}</small></div>
                <button className={`gc-toggle-button${spreadAvailable ? " is-on" : ""}`} type="button" role="switch" aria-checked={spreadAvailable} aria-label="Toggle Saturday Spread availability" disabled={availabilitySaving} onClick={() => void updateAvailability(!spreadAvailable)}><span /></button>
              </div>
            </section>

            <section className="gc-panel gc-deal-form-panel" aria-labelledby="gc-menu-manage-title">
<div className="gc-panel-heading gc-deal-heading"><div><p className="gc-section-index">04 / MENU MANAGEMENT</p><h2 id="gc-menu-manage-title">Manage your menu</h2><p>Add meals, edit published items, hide items or permanently delete them.</p></div><span className="gc-deal-icon"><Flame size={19}/></span></div>
<form className="gc-deal-form gc-menu-add-form" onSubmit={createMenuItem}>
<h3>Add a new menu item</h3>
<div className="gc-field"><label>Meal name</label><input required maxLength={100} value={newMenuItem.title} onChange={event=>setNewMenuItem(v=>({...v,title:event.target.value}))} placeholder="e.g. Family chicken combo"/></div>
<div className="gc-field"><label>Description</label><textarea required maxLength={400} rows={2} value={newMenuItem.description} onChange={event=>setNewMenuItem(v=>({...v,description:event.target.value}))} placeholder="Describe what customers will receive"/></div>
<div className="gc-field-row"><div className="gc-field"><label>Price (R)</label><input type="number" min="0.01" max="100000" step="0.01" required value={newMenuItem.price} onChange={event=>setNewMenuItem(v=>({...v,price:event.target.value}))}/></div><label className="gc-publish-check"><input type="checkbox" checked={newMenuItem.active} onChange={event=>setNewMenuItem(v=>({...v,active:event.target.checked}))}/><span className="gc-check-visual"><Check size={12}/></span><span><strong>{newMenuItem.active?"Publish immediately":"Save as hidden"}</strong></span></label></div>
<button className="gc-button gc-button-primary gc-create-button" type="submit" disabled={addingMenuItem}>{addingMenuItem?"Adding…":<><Plus size={16}/> Add menu item</>}</button>
</form>
<div className="gc-menu-admin-list">
{menuItems.length===0&&<p className="gc-notification-empty">No menu items found. Add your first meal above.</p>}
{menuItems.map(item=><form key={item.key} className="gc-deal-form" onSubmit={event=>{event.preventDefault();void saveMenuItem(item);}}>
<div className="gc-menu-item-heading"><strong>{item.title}</strong><span className={item.active?"gc-menu-status is-live":"gc-menu-status"}>{item.active?"Published":"Hidden"}</span></div>
<div className="gc-field"><label>Meal name</label><input required maxLength={100} value={item.title} onChange={event=>setMenuItems(rows=>rows.map(row=>row.key===item.key?{...row,title:event.target.value}:row))}/></div>
<div className="gc-field"><label>Description</label><textarea required maxLength={400} rows={2} value={item.description} onChange={event=>setMenuItems(rows=>rows.map(row=>row.key===item.key?{...row,description:event.target.value}:row))}/></div>
<div className="gc-field-row"><div className="gc-field"><label>Price (R)</label><input type="number" min="0.01" step="0.01" required value={item.price} onChange={event=>setMenuItems(rows=>rows.map(row=>row.key===item.key?{...row,price:Number(event.target.value)}:row))}/></div><label className="gc-publish-check"><input type="checkbox" checked={item.active} onChange={event=>setMenuItems(rows=>rows.map(row=>row.key===item.key?{...row,active:event.target.checked}:row))}/><span className="gc-check-visual"><Check size={12}/></span><span><strong>{item.active?"Visible on menu":"Hidden from menu"}</strong></span></label></div>
<div className="gc-menu-item-actions"><button className="gc-button gc-button-primary gc-create-button" type="submit" disabled={savingMenuKey===item.key}>{savingMenuKey===item.key?"Saving…":"Save changes"}</button><button className="gc-menu-delete-button" type="button" onClick={()=>void deleteMenuItem(item)} disabled={deletingMenuKey===item.key||savingMenuKey===item.key}>{deletingMenuKey===item.key?"Deleting…":<><Trash2 size={15}/> Delete item</>}</button></div>
</form>)}
</div></section>

<section className="gc-panel gc-deal-form-panel" aria-labelledby="gc-create-deal-title">
              <div className="gc-panel-heading gc-deal-heading">
                <div>
                  <p className="gc-section-index">02 / FRONT PAGE</p>
                  <h2 id="gc-create-deal-title">{editingDealId ? "Edit this special" : "Put on a special"}</h2>
                  <p>Make an offer worth gathering for.</p>
                </div>
                <span className="gc-deal-icon"><Tag size={19} aria-hidden="true" /></span>
              </div>
              {editingDealId && <button className="gc-icon-refresh" type="button" onClick={() => { setEditingDealId(null); setDealForm(emptyDeal); setDealErrors({}); }}>Cancel edit</button>}
              <form className="gc-deal-form" onSubmit={handleCreateDeal} noValidate>
                <div className="gc-field">
                  <label htmlFor="deal-title">Offer title <span>Required</span></label>
                  <input id="deal-title" value={dealForm.title} maxLength={80} onChange={(event) => setDealForm({ ...dealForm, title: event.target.value })} placeholder="e.g. Saturday Spread" aria-invalid={!!dealErrors.title} aria-describedby={dealErrors.title ? 'deal-title-error' : undefined} data-testid="input-deal-title" />
                  {dealErrors.title && <small className="gc-field-error" id="deal-title-error">{dealErrors.title}</small>}
                </div>
                <div className="gc-field">
                  <label htmlFor="deal-description">A few details <span>Required</span></label>
                  <textarea id="deal-description" rows={3} maxLength={400} value={dealForm.description} onChange={(event) => setDealForm({ ...dealForm, description: event.target.value })} placeholder="What’s included? Keep it hungry." aria-invalid={!!dealErrors.description} aria-describedby={dealErrors.description ? 'deal-description-error' : undefined} data-testid="input-deal-description" />
                  <div className="gc-input-meta"><small>{dealForm.description.length}/400</small>{dealErrors.description && <small className="gc-field-error" id="deal-description-error">{dealErrors.description}</small>}</div>
                </div>
                <div className="gc-field-row">
                  <div className="gc-field">
                    <label htmlFor="deal-price">Offer price <span>R</span></label>
                    <input id="deal-price" type="number" min="0.01" step="0.01" inputMode="decimal" value={dealForm.priceRand} onChange={(event) => setDealForm({ ...dealForm, priceRand: event.target.value })} placeholder="200" aria-invalid={!!dealErrors.priceRand} aria-describedby={dealErrors.priceRand ? 'deal-price-error' : undefined} data-testid="input-deal-price" />
                    {dealErrors.priceRand && <small className="gc-field-error" id="deal-price-error">{dealErrors.priceRand}</small>}
                  </div>
                  <div className="gc-field">
                    <label htmlFor="deal-original-price">Was <span>Optional</span></label>
                    <input id="deal-original-price" type="number" min="0.01" step="0.01" inputMode="decimal" value={dealForm.originalPriceRand} onChange={(event) => setDealForm({ ...dealForm, originalPriceRand: event.target.value })} placeholder="250" aria-invalid={!!dealErrors.originalPriceRand} aria-describedby={dealErrors.originalPriceRand ? 'deal-original-error' : undefined} data-testid="input-deal-original-price" />
                    {dealErrors.originalPriceRand && <small className="gc-field-error" id="deal-original-error">{dealErrors.originalPriceRand}</small>}
                  </div>
                </div>
                <details className="gc-more-fields">
                  <summary data-testid="button-deal-details">Add timing and image <span>Optional</span></summary>
                  <div className="gc-more-fields-body">
                    <div className="gc-field">
                      <label htmlFor="deal-image-url">Special image URL <span>HTTPS</span></label>
                      <input id="deal-image-url" type="url" value={dealForm.imageUrl} onChange={(event) => setDealForm({ ...dealForm, imageUrl: event.target.value })} placeholder="Paste a public HTTPS image link" aria-invalid={!!dealErrors.imageUrl} aria-describedby={dealErrors.imageUrl ? 'deal-image-error' : undefined} data-testid="input-deal-image" />
                      {dealErrors.imageUrl && <small className="gc-field-error" id="deal-image-error">{dealErrors.imageUrl}</small>}
                      {dealForm.imageUrl && !dealErrors.imageUrl && <img src={dealForm.imageUrl} alt="Special preview" style={{width:"100%",maxHeight:180,objectFit:"cover",marginTop:10,borderRadius:4}} />}
                      <small>Paste a public image link. Published specials with an image appear on the customer homepage.</small>
                    </div>
                    <div className="gc-field-row">
                      <div className="gc-field">
                        <label htmlFor="deal-start">Starts</label>
                        <input id="deal-start" type="datetime-local" value={dealForm.startsAt} onChange={(event) => setDealForm({ ...dealForm, startsAt: event.target.value })} aria-invalid={!!dealErrors.startsAt} aria-describedby={dealErrors.startsAt ? 'deal-start-error' : undefined} data-testid="input-deal-start" />
                        {dealErrors.startsAt && <small className="gc-field-error" id="deal-start-error">{dealErrors.startsAt}</small>}
                      </div>
                      <div className="gc-field">
                        <label htmlFor="deal-end">Ends</label>
                        <input id="deal-end" type="datetime-local" value={dealForm.endsAt} onChange={(event) => setDealForm({ ...dealForm, endsAt: event.target.value })} aria-invalid={!!dealErrors.endsAt} aria-describedby={dealErrors.endsAt ? 'deal-end-error' : undefined} data-testid="input-deal-end" />
                      </div>
                    </div>
                    {dealErrors.endsAt && <small className="gc-field-error" id="deal-end-error">{dealErrors.endsAt}</small>}
                  </div>
                </details>
                <label className="gc-publish-check">
                  <input type="checkbox" checked={dealForm.active} onChange={(event) => setDealForm({ ...dealForm, active: event.target.checked })} data-testid="checkbox-deal-active" />
                  <span className="gc-check-visual"><Check size={12} /></span>
                  <span><strong>Publish as soon as it’s created</strong><small>Show this offer on the public page.</small></span>
                </label>
                <button className="gc-button gc-button-primary gc-create-button" type="submit" disabled={dealPending} data-testid="button-create-deal">
                  {dealPending ? <><span className="gc-button-pulse" />Saving offer…</> : <>{editingDealId ? "Save changes" : <><Plus size={17} aria-hidden="true" /> Create offer</>}</> }
                </button>
              </form>
            </section>

            <section className="gc-panel gc-deals-panel" aria-labelledby="gc-deals-title">
              <div className="gc-panel-heading gc-deals-list-heading">
                <div>
                  <p className="gc-section-index">03 / CURRENT MENU</p>
                  <h2 id="gc-deals-title">Your offers</h2>
                </div>
                <button className="gc-icon-refresh" aria-label="Refresh offers" onClick={() => void loadDeals()} disabled={dealsLoading} data-testid="button-refresh-deals">
                  <RefreshCw size={16} className={dealsLoading ? 'gc-spinning' : ''} aria-hidden="true" />
                </button>
              </div>
              {dealsError ? (
                <div className="gc-inline-error" role="alert" data-testid="status-deals-error">
                  <CircleAlert size={17} /><span>{dealsError}</span><button onClick={() => void loadDeals()} data-testid="button-retry-deals">Retry</button>
                </div>
              ) : dealsLoading && deals.length === 0 ? (
                <div className="gc-deal-skeletons" aria-label="Loading offers" aria-busy="true">{[1, 2].map((item) => <div key={item}><i /><span /><span /></div>)}</div>
              ) : deals.length === 0 ? (
                <div className="gc-deal-empty" data-testid="status-deals-empty"><Tag size={18} /><span>No offers yet. Your next special starts above.</span></div>
              ) : (
                <div className="gc-deal-list">
                  {deals.map((deal) => (
                    <article className={`gc-deal-row${deal.active ? ' is-published' : ''}`} key={deal.id} data-testid={`card-deal-${deal.id}`}>
                      {deal.imageUrl ? <img src={deal.imageUrl} alt="" style={{width:46,height:46,objectFit:"cover",borderRadius:4}} /> : <div className="gc-deal-mark" aria-hidden="true"><Tag size={15} /></div>}
                      <div className="gc-deal-copy">
                        <strong data-testid={`text-deal-title-${deal.id}`}>{deal.title}</strong>
                        <span>{formatRand(deal.priceRand)}{deal.originalPriceRand ? <del>{formatRand(deal.originalPriceRand)}</del> : ''}</span>
                      </div>
                      <button className="gc-button gc-button-secondary" type="button" onClick={() => { setEditingDealId(deal.id); setDealForm({ title: deal.title, description: deal.description, priceRand: String(deal.priceRand), originalPriceRand: deal.originalPriceRand == null ? "" : String(deal.originalPriceRand), imageUrl: deal.imageUrl || "", startsAt: deal.startsAt ? new Date(deal.startsAt).toISOString().slice(0,16) : "", endsAt: deal.endsAt ? new Date(deal.endsAt).toISOString().slice(0,16) : "", active: deal.active }); setDealErrors({}); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</button>
                      <div className="gc-deal-publish">
                        <span className={`gc-publish-status${deal.active ? ' is-live' : ''}`} data-testid={`status-deal-${deal.id}`}>
                          <i />{deal.active ? 'Live' : 'Hidden'}
                        </span>
                        <button
                          className={`gc-toggle-button${deal.active ? ' is-on' : ''}`}
                          type="button"
                          role="switch"
                          aria-checked={deal.active}
                          aria-label={`${deal.active ? 'Unpublish' : 'Publish'} ${deal.title}`}
                          disabled={togglingDeal === deal.id}
                          onClick={() => void toggleDeal(deal)}
                          data-testid={`toggle-deal-${deal.id}`}
                        >
                          <span />
                        </button>
                      </div>
                      {togglingDeal === deal.id && <span className="gc-sr-only" role="status">Updating offer publication</span>}
                    </article>
                  ))}
                </div>
              )}
              <p className="gc-deals-footnote">Live offers appear on the Grill Craft front page.</p>
            </section>
          </aside>
        </div>

        <footer className="gc-console-footer">
          <span>GRILL CRAFT <i>—</i> (PTY) LTD.</span>
          <span>Flame-grilled chicken, made for sharing.</span>
          <span>COUNTER / 01</span>
        </footer>
      </div>
    </main>
  );
}

export default AdminPage;
