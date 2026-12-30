# Good and Bad Tests

Examples in TypeScript (vitest/jest) and Python (pytest). The rules are the same;
only the syntax differs.

## Good tests

Test through real interfaces, not mocks of internal parts.

```typescript
// GOOD: tests observable behaviour
test("user can checkout with valid cart", async () => {
  const cart = createCart();
  cart.add(product);
  const result = await checkout(cart, paymentMethod);
  expect(result.status).toBe("confirmed");
});
```

```python
# GOOD: tests observable behaviour
def test_user_can_checkout_with_valid_cart():
    cart = create_cart()
    cart.add(product)
    result = checkout(cart, payment_method)
    assert result.status == "confirmed"
```

Characteristics:

- Tests behaviour callers care about
- Uses the public API only
- Survives internal refactors
- Describes WHAT, not HOW
- One logical assertion per test

## Bad tests

### Implementation-detail — coupled to internal structure

```typescript
// BAD: asserts on a call to an internal collaborator
test("checkout calls paymentService.process", async () => {
  const mockPayment = jest.mock(paymentService);
  await checkout(cart, payment);
  expect(mockPayment.process).toHaveBeenCalledWith(cart.total);
});
```

```python
# BAD: asserts on a call to an internal collaborator
def test_checkout_calls_payment_service(mocker):
    mock_payment = mocker.patch("app.checkout.payment_service")
    checkout(cart, payment)
    mock_payment.process.assert_called_once_with(cart.total)
```

Red flags:

- Mocking internal collaborators
- Testing private methods
- Asserting on call counts or call order
- Test breaks when refactoring without a behaviour change
- Test name describes HOW, not WHAT
- Verifying through a side channel instead of the interface

### Side-channel verification — bypasses the interface to check the result

```typescript
// BAD: reaches past the interface into the database
test("createUser saves to database", async () => {
  await createUser({ name: "Alice" });
  const row = await db.query("SELECT * FROM users WHERE name = ?", ["Alice"]);
  expect(row).toBeDefined();
});

// GOOD: verifies through the interface
test("createUser makes user retrievable", async () => {
  const user = await createUser({ name: "Alice" });
  const retrieved = await getUser(user.id);
  expect(retrieved.name).toBe("Alice");
});
```

```python
# BAD: reaches past the interface into the database
def test_create_user_saves_to_database(db):
    create_user(name="Alice")
    row = db.execute("SELECT * FROM users WHERE name = ?", ("Alice",)).fetchone()
    assert row is not None

# GOOD: verifies through the interface
def test_create_user_makes_user_retrievable():
    user = create_user(name="Alice")
    assert get_user(user.id).name == "Alice"
```

### Tautological — expected value restates the implementation

```typescript
// BAD: expected value is recomputed the way the code computes it
test("calculateTotal sums line items", () => {
  const items = [{ price: 10 }, { price: 5 }];
  const expected = items.reduce((sum, i) => sum + i.price, 0);
  expect(calculateTotal(items)).toBe(expected);
});

// GOOD: expected value is an independent, known literal
test("calculateTotal sums line items", () => {
  expect(calculateTotal([{ price: 10 }, { price: 5 }])).toBe(15);
});
```

```python
# BAD: expected value is recomputed the way the code computes it
def test_calculate_total_sums_line_items():
    items = [{"price": 10}, {"price": 5}]
    expected = sum(i["price"] for i in items)
    assert calculate_total(items) == expected

# GOOD: expected value is an independent, known literal
def test_calculate_total_sums_line_items():
    assert calculate_total([{"price": 10}, {"price": 5}]) == 15
```

A parametrised table is still tautological if you generate the expected column.
Type the expected values out.

```python
# GOOD: every expected value is a literal traceable to the spec
@pytest.mark.parametrize(
    "items, expected",
    [
        ([], 0),
        ([{"price": 10}], 10),
        ([{"price": 10}, {"price": 5}], 15),
    ],
)
def test_calculate_total(items, expected):
    assert calculate_total(items) == expected
```
