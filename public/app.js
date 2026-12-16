(function () {
  var TOKEN_KEY = 'orderServiceToken';
  var USER_KEY = 'orderServiceUser';

  var CANCELABLE = ['CREATED', 'PAYMENT_PENDING', 'PAYMENT_FAILED', 'PAID'];
  var PAYABLE = ['CREATED', 'PAYMENT_FAILED'];
  var STATUS_LABELS = {
    CREATED: 'создан',
    PAYMENT_PENDING: 'ожидает оплаты',
    PAID: 'оплачен',
    COOKING: 'готовится',
    READY: 'готов',
    DELIVERY_REQUESTED: 'ищет курьера',
    DELIVERING: 'в доставке',
    DELIVERED: 'доставлен',
    CANCELLED: 'отменён',
    PAYMENT_FAILED: 'оплата не прошла'
  };

  var state = {
    token: localStorage.getItem(TOKEN_KEY) || '',
    user: null,
    restaurants: [],
    orders: [],
    staffOrders: [],
    staffRestaurant: null,
    returnOrderId: new URLSearchParams(window.location.search).get('orderId') || ''
  };

  try {
    state.user = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch (error) {
    state.user = null;
  }

  var el = {
    message: document.getElementById('message'),
    authSection: document.getElementById('auth-section'),
    appSection: document.getElementById('app-section'),
    registerForm: document.getElementById('register-form'),
    registerLogin: document.getElementById('register-login'),
    registerPassword: document.getElementById('register-password'),
    registerRole: document.getElementById('register-role'),
    loginForm: document.getElementById('login-form'),
    loginLogin: document.getElementById('login-login'),
    loginPassword: document.getElementById('login-password'),
    currentUser: document.getElementById('current-user'),
    logout: document.getElementById('logout-button'),
    customerView: document.getElementById('customer-view'),
    staffView: document.getElementById('staff-view'),
    restaurantSelect: document.getElementById('restaurant-select'),
    deliveryAddress: document.getElementById('delivery-address'),
    deliveryLatitude: document.getElementById('delivery-latitude'),
    deliveryLongitude: document.getElementById('delivery-longitude'),
    itemsBody: document.getElementById('items-body'),
    addItem: document.getElementById('add-item-button'),
    createOrderForm: document.getElementById('create-order-form'),
    ordersBody: document.getElementById('orders-body'),
    refreshOrders: document.getElementById('refresh-orders-button'),
    restaurantCreateBlock: document.getElementById('restaurant-create-block'),
    restaurantForm: document.getElementById('restaurant-form'),
    restaurantName: document.getElementById('restaurant-name'),
    restaurantAddress: document.getElementById('restaurant-address'),
    restaurantLatitude: document.getElementById('restaurant-latitude'),
    restaurantLongitude: document.getElementById('restaurant-longitude'),
    staffOrdersBlock: document.getElementById('staff-orders-block'),
    staffRestaurantName: document.getElementById('staff-restaurant-name'),
    staffRestaurantAddress: document.getElementById('staff-restaurant-address'),
    staffStatusFilter: document.getElementById('staff-status-filter'),
    staffOrdersBody: document.getElementById('staff-orders-body'),
    refreshStaffOrders: document.getElementById('refresh-staff-orders-button')
  };

  function showMessage(text, isError) {
    el.message.textContent = text ? (isError ? 'Ошибка: ' + text : text) : '';
    el.message.dataset.type = isError ? 'error' : 'success';
  }

  function clearMessage() {
    showMessage('');
  }

  function statusText(status) {
    return STATUS_LABELS[status] ? status + ' (' + STATUS_LABELS[status] + ')' : status;
  }

  function formatDate(value) {
    if (!value) return '';
    var date = new Date(value);
    return isNaN(date.getTime()) ? value : date.toLocaleString('ru-RU');
  }

  async function api(path, options) {
    var settings = options || {};
    var headers = { 'Content-Type': 'application/json' };
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    var response = await fetch(path, {
      method: settings.method || 'GET',
      headers: headers,
      body: settings.body
    });
    var data = null;
    try { data = await response.json(); } catch (error) { data = null; }
    if (!response.ok) {
      if (response.status === 401 && state.token) {
        logout();
        showMessage('Сессия истекла, войдите снова.', true);
      }
      var message = data && data.error && data.error.message ? data.error.message : 'Ошибка ' + response.status;
      var failure = new Error(message);
      failure.status = response.status;
      throw failure;
    }
    return data;
  }

  function setAuth(data) {
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem(TOKEN_KEY, state.token);
    localStorage.setItem(USER_KEY, JSON.stringify(state.user));
  }

  function logout() {
    state.token = '';
    state.user = null;
    state.orders = [];
    state.restaurants = [];
    state.staffOrders = [];
    state.staffRestaurant = null;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    el.appSection.hidden = true;
    el.authSection.hidden = false;
    el.customerView.hidden = true;
    el.staffView.hidden = true;
    el.currentUser.textContent = '';
    clearMessage();
  }

  function renderAuthState() {
    var loggedIn = Boolean(state.token && state.user);
    el.authSection.hidden = loggedIn;
    el.appSection.hidden = !loggedIn;
    if (!loggedIn) return;
    el.currentUser.textContent = state.user.login + ' (' + state.user.role + ')';
    var isCustomer = state.user.role === 'CUSTOMER';
    el.customerView.hidden = !isCustomer;
    el.staffView.hidden = isCustomer;
  }

  function fillRestaurantSelect() {
    el.restaurantSelect.textContent = '';
    var placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Выберите ресторан';
    el.restaurantSelect.appendChild(placeholder);
    state.restaurants.forEach(function (restaurant) {
      var option = document.createElement('option');
      option.value = restaurant.id;
      option.textContent = restaurant.name + ' — ' + restaurant.address;
      el.restaurantSelect.appendChild(option);
    });
  }

  async function loadRestaurants() {
    var data = await api('/api/restaurants');
    state.restaurants = data.items || [];
    fillRestaurantSelect();
  }

  function addItemRow(item) {
    var values = item || { name: '', quantity: 1, price: '' };
    var row = document.createElement('tr');

    var nameCell = document.createElement('td');
    var nameInput = document.createElement('input');
    nameInput.className = 'item-name';
    nameInput.maxLength = 200;
    nameInput.placeholder = 'Название блюда';
    nameInput.value = values.name;
    nameCell.appendChild(nameInput);

    var quantityCell = document.createElement('td');
    var quantityInput = document.createElement('input');
    quantityInput.className = 'item-quantity';
    quantityInput.type = 'number';
    quantityInput.min = '1';
    quantityInput.step = '1';
    quantityInput.value = values.quantity;
    quantityCell.appendChild(quantityInput);

    var priceCell = document.createElement('td');
    var priceInput = document.createElement('input');
    priceInput.className = 'item-price';
    priceInput.type = 'number';
    priceInput.min = '0';
    priceInput.step = '0.01';
    priceInput.placeholder = '0.00';
    priceInput.value = values.price;
    priceCell.appendChild(priceInput);

    var actionCell = document.createElement('td');
    var removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.textContent = 'Удалить';
    removeButton.addEventListener('click', function () {
      row.remove();
      if (!el.itemsBody.querySelector('tr')) addItemRow();
    });
    actionCell.appendChild(removeButton);

    row.appendChild(nameCell);
    row.appendChild(quantityCell);
    row.appendChild(priceCell);
    row.appendChild(actionCell);
    el.itemsBody.appendChild(row);
  }

  function readItems() {
    var items = [];
    el.itemsBody.querySelectorAll('tr').forEach(function (row) {
      var name = row.querySelector('.item-name').value.trim();
      var quantity = Number(row.querySelector('.item-quantity').value);
      var price = row.querySelector('.item-price').value.trim();
      if (!name && !price) return;
      items.push({ name: name, quantity: quantity, price: price });
    });
    return items;
  }

  function actionButton(text, handler) {
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', handler);
    return button;
  }

  async function payOrder(orderId) {
    try {
      var payment = await api('/api/orders/' + encodeURIComponent(orderId) + '/payment', { method: 'POST' });
      if (payment.confirmationUrl) {
        window.location.assign(payment.confirmationUrl);
        return;
      }
      showMessage('Платёж создан, статус: ' + statusText(payment.status), false);
      await loadCustomerOrders();
    } catch (error) {
      showMessage(error.message, true);
    }
  }

  async function cancelOrder(orderId) {
    if (!window.confirm('Отменить заказ ' + orderId + '?')) return;
    try {
      var result = await api('/api/orders/' + encodeURIComponent(orderId) + '/cancel', { method: 'POST' });
      var text = 'Заказ отменён.';
      if (result.refund === 'SUCCEEDED') text += ' Возврат выполнен.';
      if (result.refund === 'FAILED') text += ' Возврат не выполнен.';
      showMessage(text, result.refund === 'FAILED');
      await loadCustomerOrders();
    } catch (error) {
      showMessage(error.message, true);
    }
  }

  function renderCustomerOrders() {
    el.ordersBody.textContent = '';
    state.orders.forEach(function (order) {
      var row = document.createElement('tr');
      [order.id, order.restaurantName, statusText(order.status), order.totalPrice].forEach(function (value) {
        var cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      });

      var actions = document.createElement('td');
      if (PAYABLE.indexOf(order.status) !== -1) {
        actions.appendChild(actionButton('Оплатить', function () { payOrder(order.id); }));
      }
      if (CANCELABLE.indexOf(order.status) !== -1) {
        actions.appendChild(actionButton('Отменить', function () { cancelOrder(order.id); }));
      }
      row.appendChild(actions);
      el.ordersBody.appendChild(row);
    });
    if (!state.orders.length) {
      var emptyRow = document.createElement('tr');
      var emptyCell = document.createElement('td');
      emptyCell.colSpan = 5;
      emptyCell.textContent = 'Заказов нет';
      emptyRow.appendChild(emptyCell);
      el.ordersBody.appendChild(emptyRow);
    }
  }

  async function loadCustomerOrders() {
    var data = await api('/api/orders?limit=50');
    state.orders = data.items || [];
    renderCustomerOrders();
    if (state.returnOrderId) {
      var order = state.orders.find(function (item) { return item.id === state.returnOrderId; });
      if (order) {
        showMessage('Статус заказа: ' + statusText(order.status), false);
      }
      state.returnOrderId = '';
    }
  }

  function renderStaffRestaurant() {
    var hasRestaurant = Boolean(state.staffRestaurant);
    el.restaurantCreateBlock.hidden = hasRestaurant;
    el.staffOrdersBlock.hidden = !hasRestaurant;
    if (!hasRestaurant) return;
    el.staffRestaurantName.textContent = state.staffRestaurant.name;
    el.staffRestaurantAddress.textContent = state.staffRestaurant.address;
  }

  async function loadStaffRestaurant() {
    try {
      state.staffRestaurant = await api('/api/restaurants/me');
    } catch (error) {
      if (error.status === 404) {
        state.staffRestaurant = null;
      } else {
        throw error;
      }
    }
    renderStaffRestaurant();
  }

  async function staffAction(orderId, action) {
    try {
      var result = await api('/api/orders/' + encodeURIComponent(orderId) + '/' + action, { method: 'POST' });
      var text = 'Статус: ' + statusText(result.status);
      if (result.deliveryId) text += ', доставка ' + result.deliveryId;
      showMessage(text, false);
      await loadStaffOrders();
    } catch (error) {
      showMessage(error.message, true);
    }
  }

  function renderStaffOrders() {
    el.staffOrdersBody.textContent = '';
    state.staffOrders.forEach(function (order) {
      var row = document.createElement('tr');
      var itemsText = (order.items || []).map(function (item) {
        return item.name + ' x' + item.quantity + ' = ' + item.price;
      }).join('; ');

      [order.id, statusText(order.status), order.deliveryAddress, order.totalPrice, itemsText].forEach(function (value) {
        var cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      });

      var actions = document.createElement('td');
      if (order.status === 'PAID') {
        actions.appendChild(actionButton('В готовку', function () { staffAction(order.id, 'cooking'); }));
      }
      if (order.status === 'COOKING' || (order.status === 'READY' && !order.deliveryId)) {
        actions.appendChild(actionButton('Готов', function () { staffAction(order.id, 'ready'); }));
      }
      row.appendChild(actions);
      el.staffOrdersBody.appendChild(row);
    });
    if (!state.staffOrders.length) {
      var emptyRow = document.createElement('tr');
      var emptyCell = document.createElement('td');
      emptyCell.colSpan = 6;
      emptyCell.textContent = 'Заказов нет';
      emptyRow.appendChild(emptyCell);
      el.staffOrdersBody.appendChild(emptyRow);
    }
  }

  async function loadStaffOrders() {
    if (!state.staffRestaurant) {
      state.staffOrders = [];
      renderStaffOrders();
      return;
    }
    var query = '/api/staff/orders?limit=50';
    if (el.staffStatusFilter.value) {
      query += '&status=' + encodeURIComponent(el.staffStatusFilter.value);
    }
    var data = await api(query);
    state.staffOrders = data.items || [];
    renderStaffOrders();
  }

  async function enterApp() {
    renderAuthState();
    if (!state.user) return;
    try {
      if (state.user.role === 'CUSTOMER') {
        await loadRestaurants();
        await loadCustomerOrders();
      } else {
        await loadStaffRestaurant();
        if (state.staffRestaurant) await loadStaffOrders();
      }
    } catch (error) {
      showMessage(error.message, true);
    }
  }

  el.registerForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    try {
      var data = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          login: el.registerLogin.value.trim(),
          password: el.registerPassword.value,
          role: el.registerRole.value
        })
      });
      setAuth(data);
      el.registerForm.reset();
      showMessage('Регистрация выполнена.', false);
      await enterApp();
    } catch (error) {
      showMessage(error.message, true);
    }
  });

  el.loginForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    try {
      var data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          login: el.loginLogin.value.trim(),
          password: el.loginPassword.value
        })
      });
      setAuth(data);
      el.loginForm.reset();
      showMessage('Вход выполнен.', false);
      await enterApp();
    } catch (error) {
      showMessage(error.message, true);
    }
  });

  el.logout.addEventListener('click', logout);
  el.addItem.addEventListener('click', function () { addItemRow(); });
  el.refreshOrders.addEventListener('click', function () {
    loadCustomerOrders().catch(function (error) { showMessage(error.message, true); });
  });
  el.refreshStaffOrders.addEventListener('click', function () {
    loadStaffOrders().catch(function (error) { showMessage(error.message, true); });
  });
  el.staffStatusFilter.addEventListener('change', function () {
    loadStaffOrders().catch(function (error) { showMessage(error.message, true); });
  });

  el.createOrderForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    var items = readItems();
    if (!items.length) {
      showMessage('Добавьте хотя бы одну позицию.', true);
      return;
    }
    try {
      await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId: el.restaurantSelect.value,
          deliveryAddress: el.deliveryAddress.value.trim(),
          deliveryLatitude: Number(el.deliveryLatitude.value),
          deliveryLongitude: Number(el.deliveryLongitude.value),
          items: items.map(function (item) {
            return { name: item.name, quantity: Number(item.quantity), price: item.price };
          })
        })
      });
      el.itemsBody.textContent = '';
      addItemRow();
      showMessage('Заказ создан.', false);
      await loadCustomerOrders();
    } catch (error) {
      showMessage(error.message, true);
    }
  });

  el.restaurantForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    try {
      var body = {
        name: el.restaurantName.value.trim(),
        address: el.restaurantAddress.value.trim()
      };
      if (el.restaurantLatitude.value !== '') body.latitude = Number(el.restaurantLatitude.value);
      if (el.restaurantLongitude.value !== '') body.longitude = Number(el.restaurantLongitude.value);
      state.staffRestaurant = await api('/api/restaurants', { method: 'POST', body: JSON.stringify(body) });
      el.restaurantForm.reset();
      renderStaffRestaurant();
      showMessage('Ресторан создан.', false);
      await loadStaffOrders();
    } catch (error) {
      showMessage(error.message, true);
    }
  });

  addItemRow();
  renderAuthState();
  if (state.token && state.user) {
    enterApp();
  }
})();
