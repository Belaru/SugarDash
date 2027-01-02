import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CancellationNote, CancelOrderButton } from '../ui/Cancellation';
import { MapWidget } from '../components/MapWidget';
import { getRestaurantStaffMapMarkers } from '../components/restaurantStaffMapMarkers';
import { listRestaurantOrders, updateRestaurantOrder, type RestaurantOrderAction } from '../api/orders';
import {
	getMyRestaurant,
	pauseMyRestaurant,
	updateMyMenuItemDetails,
	updateMyMenuItemStatus,
	type RestaurantDetails,
} from '../api/restaurants';
import type { Order } from '../types/order';

interface RestaurantDashboardProps {
	token: string;
}

interface MenuItemEdit {
	itemId: number;
	itemName: string;
	price: string;
	imageUrl: string;
}

type RestaurantView = 'orders' | 'history' | 'menu';

const historicalOrderStatuses = new Set<Order['orderStatus']>([
	'delivered',
	'completed',
	'cancelled',
	'refunded',
]);

const actionsByStatus: Partial<Record<Order['orderStatus'], RestaurantOrderAction[]>> = {
	placed: ['accept', 'cancel'],
	accepted: ['preparing', 'cancel'],
	preparing: ['ready', 'cancel'],
};

const actionLabels: Record<RestaurantOrderAction, string> = {
	accept: 'Accept',
	preparing: 'Start preparing',
	ready: 'Mark as ready',
	cancel: 'Cancel order',
};

export default function RestaurantDashboard({ token }: RestaurantDashboardProps) {
	const [searchParams, setSearchParams] = useSearchParams();
	const requestedView = searchParams.get('view');
	const view: RestaurantView = requestedView === 'menu' || requestedView === 'history'
		? requestedView
		: 'orders';
	const setView = (nextView: RestaurantView) => setSearchParams({ view: nextView });
	const [orders, setOrders] = useState<Order[]>([]);
	const [restaurant, setRestaurant] = useState<RestaurantDetails | null>(null);
	const [loading, setLoading] = useState(true);
	const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);
	const [updatingRestaurantStatus, setUpdatingRestaurantStatus] = useState(false);
	const [updatingMenuItemId, setUpdatingMenuItemId] = useState<number | null>(null);
	const [editingMenuItem, setEditingMenuItem] = useState<MenuItemEdit | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [cancelledOrder, setCancelledOrder] = useState<Order | null>(null);
	const [orderActionError, setOrderActionError] = useState<{ orderId: number; message: string } | null>(null);
	const [mapTileError, setMapTileError] = useState<string | null>(null);
	const [mapRefreshError, setMapRefreshError] = useState<string | null>(null);
	const restaurantMapMarkers = useMemo(
		() => restaurant ? getRestaurantStaffMapMarkers(restaurant) : [],
		[restaurant]
	);
	const handleMapTileError = useCallback(() => {
		setMapTileError('Map tiles could not be loaded. Check your connection.');
	}, []);
	const currentOrders = orders.filter((order) => !historicalOrderStatuses.has(order.orderStatus));
	const historicalOrders = orders.filter((order) => historicalOrderStatuses.has(order.orderStatus));

	async function refreshOrders() {
		setOrders(await listRestaurantOrders(token));
	}

	useEffect(() => {
		let active = true;
		void Promise.all([listRestaurantOrders(token), getMyRestaurant(token)])
			.then(([restaurantOrders, staffRestaurant]) => {
				if (active) {
					setOrders(restaurantOrders);
					setRestaurant(staffRestaurant);
				}
			})
			.catch((requestError: unknown) => {
				if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load orders.');
			})
			.finally(() => {
				if (active) setLoading(false);
			});
		return () => { active = false; };
	}, [token, view]);

	useEffect(() => {
		let active = true;
		let timeoutId: number;

		const refreshCourierLocations = async () => {
			try {
				const latestRestaurant = await getMyRestaurant(token);
				if (active) {
					setRestaurant((current) => current ? {
						...current,
						latitude: latestRestaurant.latitude,
						longitude: latestRestaurant.longitude,
						activeCouriers: latestRestaurant.activeCouriers ?? [],
					} : latestRestaurant);
					setMapRefreshError(null);
				}
			} catch (requestError: unknown) {
				if (active) {
					setMapRefreshError(
						requestError instanceof Error
							? requestError.message
							: 'Could not refresh picked-up courier locations.'
					);
				}
			}

			if (active) {
				timeoutId = window.setTimeout(() => void refreshCourierLocations(), 10_000);
			}
		};

		timeoutId = window.setTimeout(() => void refreshCourierLocations(), 10_000);
		return () => {
			active = false;
			window.clearTimeout(timeoutId);
		};
	}, [token]);

	async function refreshDashboard() {
		const [restaurantOrders, staffRestaurant] = await Promise.all([
			listRestaurantOrders(token),
			getMyRestaurant(token),
		]);
		setOrders(restaurantOrders);
		setRestaurant(staffRestaurant);
	}

	async function handleAction(orderId: number, action: RestaurantOrderAction) {
		setUpdatingOrderId(orderId);
		setError(null);
		setOrderActionError(null);
		try {
			await updateRestaurantOrder(token, orderId, action);
			await refreshOrders();
		} catch (requestError) {
			setOrderActionError({
				orderId,
				message: requestError instanceof Error ? requestError.message : 'Could not update the order.',
			});
		} finally {
			setUpdatingOrderId(null);
		}
	}

	async function handlePauseRestaurant() {
		if (!restaurant || restaurant.status !== 'open') return;
		setUpdatingRestaurantStatus(true);
		setError(null);
		try {
			await pauseMyRestaurant(token);
			await refreshDashboard();
		} catch (requestError) {
			setError(requestError instanceof Error ? requestError.message : 'Could not update restaurant status.');
		} finally {
			setUpdatingRestaurantStatus(false);
		}
	}

	async function handleMenuItemStatusChange(itemId: number, status: 'available' | 'sold_out') {
		setUpdatingMenuItemId(itemId);
		setError(null);
		try {
			await updateMyMenuItemStatus(token, itemId, status);
			await refreshDashboard();
		} catch (requestError) {
			setError(requestError instanceof Error ? requestError.message : 'Could not update item availability.');
		} finally {
			setUpdatingMenuItemId(null);
		}
	}

	async function handleSaveMenuItemDetails(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!editingMenuItem) return;

		setUpdatingMenuItemId(editingMenuItem.itemId);
		setError(null);
		try {
			await updateMyMenuItemDetails(token, editingMenuItem.itemId, {
				name: editingMenuItem.itemName.trim(),
				price: Number(editingMenuItem.price),
				imageUrl: editingMenuItem.imageUrl.trim() || null,
			});
			setEditingMenuItem(null);
			await refreshDashboard();
		} catch (requestError) {
			setError(requestError instanceof Error ? requestError.message : 'Could not update menu item details.');
		} finally {
			setUpdatingMenuItemId(null);
		}
	}

	return (
		<section aria-labelledby="restaurant-orders-heading" className="card">
			<header className="page-heading">
				<div>
					<h1 id="restaurant-orders-heading" className="page-title">{restaurant?.restaurantName ?? 'Restaurant dashboard'}</h1>
				</div>
				{restaurant && <span className={`badge badge-${restaurant.status}`}>{restaurant.status}</span>}
			</header>
			{restaurant && (
				<div className="restaurant-availability-actions">
					<p className="muted">Restaurant availability</p>
					{restaurant.status === 'open' && (
						<button
							type="button"
							className="btn btn-secondary restaurant-pause-button"
							disabled={updatingRestaurantStatus}
							onClick={() => void handlePauseRestaurant()}
						>
							{updatingRestaurantStatus ? 'Updating…' : 'Pause restaurant'}
						</button>
					)}
				</div>
			)}
			{restaurant && (
				<section className="restaurant-location-section" aria-labelledby="restaurant-location-heading">
					<h2 id="restaurant-location-heading">Restaurant and picked-up courier locations</h2>
					<p className="muted">The storefront marks your restaurant. Cars show couriers carrying your orders.</p>
					{mapRefreshError && (
						<p className="alert alert-error" role="alert">
							Could not refresh courier locations. Showing the last loaded data. {mapRefreshError}
						</p>
					)}
					{mapTileError && <p className="alert alert-error" role="alert">{mapTileError}</p>}
					<div className="restaurant-map-shell">
						<MapWidget
							markers={restaurantMapMarkers}
							ariaLabel={`Map showing ${restaurant.restaurantName}`}
							className="restaurant-location-map"
							onTileError={handleMapTileError}
						/>
					</div>
				</section>
			)}
			{loading && <p className="muted" role="status">Loading your restaurant workspace…</p>}
			{error && <div role="alert" className="alert alert-error">{error}</div>}
			<nav className="view-tabs" aria-label="Restaurant pages">
				<button type="button" className={view === 'orders' ? 'view-tab active' : 'view-tab'} aria-current={view === 'orders' ? 'page' : undefined} onClick={() => setView('orders')}>Incoming Orders</button>
				<button type="button" className={view === 'history' ? 'view-tab active' : 'view-tab'} aria-current={view === 'history' ? 'page' : undefined} onClick={() => setView('history')}>Order History</button>
				<button type="button" className={view === 'menu' ? 'view-tab active' : 'view-tab'} aria-current={view === 'menu' ? 'page' : undefined} onClick={() => setView('menu')}>Menu &amp; Availability</button>
			</nav>
			{view === 'menu' && <>
			<h3>Menu & Availability</h3>
			<p className="muted">Add a public HTTP(S) image URL to show a photo on the customer menu.</p>
			{restaurant && restaurant.menuItems.length === 0 && (
				<p className="muted">No menu items for this restaurant.</p>
			)}
			{restaurant && restaurant.menuItems.length > 0 && (
				<div className="table-wrap">
					<table>
						<thead>
							<tr>
								<th scope="col">Item</th>
								<th scope="col">Price</th>
								<th scope="col">Image URL</th>
								<th scope="col">Availability</th>
								<th scope="col" className="col-actions">Action</th>
							</tr>
						</thead>
						<tbody>
							{restaurant.menuItems.map((item) => (
								<tr key={item.itemId}>
									{editingMenuItem?.itemId === item.itemId ? (
										<>
											<td>
												<input
													type="text"
													aria-label={`Name for ${item.itemName}`}
													required
													value={editingMenuItem.itemName}
													onChange={(event) => setEditingMenuItem({
														...editingMenuItem,
														itemName: event.target.value,
													})}
												/>
											</td>
											<td>
												<input
													type="number"
													aria-label={`Price for ${item.itemName}`}
													min="0.01"
													step="0.01"
													required
													value={editingMenuItem.price}
													onChange={(event) => setEditingMenuItem({
														...editingMenuItem,
														price: event.target.value,
													})}
												/>
											</td>
										</>
									) : (
										<>
											<td>{item.itemName}</td>
											<td>${item.price.toFixed(2)}</td>
										</>
									)}
									<td>
										{editingMenuItem?.itemId === item.itemId ? (
											<input
												className="menu-image-url-field"
												type="text" inputMode="url"
												aria-label={`Image URL for ${item.itemName}`}
												placeholder="https://example.com/image.jpg"
												maxLength={2048}
												value={editingMenuItem.imageUrl}
												onChange={(event) => setEditingMenuItem({
													...editingMenuItem,
													imageUrl: event.target.value,
												})}
											/>
										) : item.imageUrl ? (
											<img className="menu-image-preview" src={item.imageUrl} alt="" />
										) : (
											<span className="muted">No image</span>
										)}
									</td>
									<td>{item.status === 'available' ? 'Available' : 'Sold Out'}</td>
									<td className="menu-item-actions-cell">
										<div className="menu-item-actions">
											{editingMenuItem?.itemId === item.itemId ? (
												<form className="menu-item-actions" onSubmit={(event) => void handleSaveMenuItemDetails(event)}>
													<button
														type="submit"
														className="btn"
														disabled={updatingMenuItemId === item.itemId}
													>
														{updatingMenuItemId === item.itemId ? 'Saving…' : 'Save'}
													</button>
													<button
														type="button"
														className="btn btn-secondary"
														disabled={updatingMenuItemId === item.itemId}
														onClick={() => setEditingMenuItem(null)}
													>
														Cancel
													</button>
												</form>
											) : (
												<span className="menu-item-edit-wrapper">
													<button
														type="button"
														className="btn btn-secondary menu-item-edit-btn"
														aria-label={`Edit ${item.itemName}`}
														title="Edit"
														disabled={updatingMenuItemId === item.itemId}
														onClick={() => setEditingMenuItem({
															itemId: item.itemId,
															itemName: item.itemName,
															price: String(item.price),
															imageUrl: item.imageUrl ?? '',
														})}
													>
														<svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
															<path d="m14.5 6.5 3 3M4 20l4.8-1 10.7-10.7a2.1 2.1 0 0 0-3-3L5.8 16 4 20Z" />
														</svg>
													</button>
													<span className="menu-item-edit-tooltip" role="tooltip">Edit</span>
												</span>
											)}
											<button
												type="button"
												className="btn menu-item-availability-btn"
												disabled={updatingMenuItemId === item.itemId || editingMenuItem?.itemId === item.itemId}
												onClick={() => void handleMenuItemStatusChange(
													item.itemId,
													item.status === 'available' ? 'sold_out' : 'available'
												)}
											>
												{updatingMenuItemId === item.itemId
													? 'Updating…'
													: item.status === 'available' ? 'Mark sold out' : 'Mark available'}
											</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			</>}
			{view === 'orders' && <>
			<h3>Restaurant Orders</h3>
			{cancelledOrder && (
				<div role="status" className="alert alert-success">
					Order #{cancelledOrder.orderId} cancelled. The customer can see your reason in Order History.
					<button className="link-btn" type="button" onClick={() => setCancelledOrder(null)}>Dismiss</button>
				</div>
			)}
			{currentOrders.some(order => actionsByStatus[order.orderStatus]?.includes('cancel')) &&
				<p className="muted">You can cancel an order until you mark it ready.</p>}

			{!loading && currentOrders.length === 0 && <p className="muted">No current orders for this restaurant.</p>}

			{!loading && currentOrders.length > 0 && (
			<div className="table-wrap">
				<table>
				<thead>
					<tr>
					<th scope="col">Order</th>
					<th scope="col">Placed</th>
					<th scope="col">Items</th>
					<th scope="col">Total</th>
					<th scope="col">Status</th>
					<th scope="col" className="col-actions">Actions</th>
					</tr>
				</thead>
				<tbody>
					{currentOrders.map((order) => (
					<tr key={order.orderId}>
						<td>#{order.orderId}</td>
						<td>{new Date(order.createdAt).toLocaleString()}</td>
						<td>
							{order.items.map((item, i) => (
								<div key={`${item.itemName}-${i}`}>
								{item.quantity} x {item.itemName}
								</div>
							))}
						</td>
						<td>${order.total.toFixed(2)}</td>
						<td>
						<span className={`badge badge-${order.orderStatus}`}>{order.orderStatus}</span>
						</td>
						<td>
						<div className="actions">
							{(actionsByStatus[order.orderStatus] ?? []).map((action) => action === 'cancel' ? (
								<CancelOrderButton key={action} role="restaurant" orderId={order.orderId}
									disabled={updatingOrderId === order.orderId}
									onConfirm={async reason => {
										const updated = await updateRestaurantOrder(token, order.orderId, 'cancel', reason);
										setCancelledOrder(updated);
										setOrders(current => current.map(item => item.orderId === updated.orderId ? updated : item));
									}} />
							) : (
								<button key={action} type="button" className="btn"
									disabled={updatingOrderId === order.orderId}
									onClick={() => void handleAction(order.orderId, action)}>
									{actionLabels[action]}
								</button>
							))}
							{orderActionError?.orderId === order.orderId && (
							<p className="order-action-error" role="alert">
								{orderActionError.message}
							</p>
							)}
						</div>
						</td>
					</tr>
					))}
				</tbody>
				</table>
			</div>
			)}
			</>}
			{view === 'history' && <>
			<h3>Order History</h3>
			{!loading && historicalOrders.length === 0 && (
				<p className="muted">Completed or cancelled orders will appear here.</p>
			)}
			{!loading && historicalOrders.length > 0 && (
				<div className="table-wrap">
					<table>
						<thead>
							<tr>
								<th scope="col">Order</th>
								<th scope="col">Placed</th>
								<th scope="col">Items</th>
								<th scope="col">Total</th>
								<th scope="col">Status</th>
							</tr>
						</thead>
						<tbody>
							{historicalOrders.map((order) => (
								<tr key={order.orderId}>
									<td>#{order.orderId}</td>
									<td>{new Date(order.createdAt).toLocaleString()}</td>
									<td>
										<CancellationNote order={order} />
										{order.items.map((item, index) => (
											<div key={`${item.itemName}-${index}`}>
												{item.quantity} x {item.itemName}
											</div>
										))}
									</td>
									<td>${order.total.toFixed(2)}</td>
									<td>
										<span className={`badge badge-${order.orderStatus}`}>
											{order.orderStatus.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())}
										</span>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
			</>}
		</section>
	);
}
