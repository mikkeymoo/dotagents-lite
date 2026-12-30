# When to Mock

Mock at **system boundaries** only:

- External APIs (payment, email, an LLM provider)
- Databases (sometimes — prefer a real test database)
- Time and randomness
- The filesystem (sometimes)

Don't mock:

- Your own classes and modules
- Internal collaborators
- Anything you control

## Designing for mockability

At system boundaries, design interfaces that are easy to mock.

### 1. Use dependency injection

Pass external dependencies in rather than constructing them internally.

```typescript
// Easy to mock
function processPayment(order, paymentClient) {
  return paymentClient.charge(order.total);
}

// Hard to mock
function processPayment(order) {
  const client = new StripeClient(process.env.STRIPE_KEY);
  return client.charge(order.total);
}
```

```python
# Easy to mock — pass the client in
def process_payment(order, payment_client):
    return payment_client.charge(order.total)

# Hard to mock — constructs its own client from the environment
def process_payment(order):
    client = StripeClient(os.environ["STRIPE_KEY"])
    return client.charge(order.total)
```

Injection beats `mocker.patch("module.StripeClient")` for the same reason it beats
`jest.mock`: patching binds the test to the import path, so moving the import
breaks a test whose behaviour did not change.

### 2. Prefer SDK-style interfaces over generic fetchers

Write one function per external operation instead of a single generic call with
conditional logic inside.

```typescript
// GOOD: each function is independently mockable
const api = {
  getUser: (id) => fetch(`/users/${id}`),
  getOrders: (userId) => fetch(`/users/${userId}/orders`),
  createOrder: (data) => fetch("/orders", { method: "POST", body: data }),
};

// BAD: mocking requires conditional logic inside the mock
const api = {
  fetch: (endpoint, options) => fetch(endpoint, options),
};
```

```python
# GOOD: each method is independently mockable
class OrdersApi:
    def get_user(self, user_id): ...
    def get_orders(self, user_id): ...
    def create_order(self, data): ...

# BAD: the mock needs a branch per endpoint
class OrdersApi:
    def request(self, endpoint, **options): ...
```

The SDK approach means:

- Each mock returns one specific shape
- No conditional logic in test setup
- It's obvious which endpoints a test exercises
- Type safety per endpoint
