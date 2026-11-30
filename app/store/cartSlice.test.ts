import { describe, it, expect } from "vitest";
import cartReducer, { addItem, clearCart, removeBoxItem, removeItem, selectCartCount, selectCartItems, selectCartTotal, setQuantity, updateItemByBoxID } from "./cartSlice";
import type { ICartItem } from "@/types";

// Helper: builds a valid item so each test only states what it cares about.
const makeItem = (overrides: Partial<ICartItem> = {}): ICartItem => ({
  id: "1",
  name: "Glazed",
  discription: "A classic glazed donut.",
  price: 2.5,
  quantity: 1,
  image: "/images/donuts/glazed.png",
  ...overrides,
});

describe("cartSlice › addItem", () => {
  it("adds a new item to an empty cart", () => {
    const state = { items: [] }
    const next = cartReducer(state, addItem(makeItem({ id: "2" })))
    expect(next.items).toHaveLength(1)
  }); 

  it("increments quantity for an existing item with the same id", () => {
    const state = { items: [makeItem({ id: "2", quantity: 1 })] }
    const next = cartReducer(state, addItem(makeItem({ id: "2", quantity: 2 })))
    expect(next.items).toHaveLength(1)
    expect(next.items[0].quantity).toBe(3)
  });

  it("does not merge items with different Ids", () => {
    const state = { items: [makeItem({ id: "2", })] }
    const next = cartReducer(state, addItem(makeItem({ id: "3"})))
    expect(next.items).toHaveLength(2)
  });

  it("does not merge boxes that share an id but have different boxIDs", () => {
    const state = { items: [makeItem({ id: "5", boxID: "a" })] }
    const next = cartReducer(state, addItem(makeItem({ id: "5", boxID: "b" })))
    expect(next.items).toHaveLength(2)
  });

});


describe("cartSlice › updateItemByBoxID", () => {
  it("updates only the fields in `updated` on the matching box", () => {
    const state = { items: [makeItem({ id: "5", boxID: "a", quantity: 1, name: "Box of 6" })] }
    const next = cartReducer(state, updateItemByBoxID({ boxID: "a", updated: { quantity: 2 } }))
    expect(next.items[0].quantity).toBe(2)
    expect(next.items[0].name).toBe("Box of 6")
  });

  it("leaves other boxes alone", () => {
    const state = { items: [makeItem({ id: "5", boxID: "a", quantity: 1 }), makeItem({ id: "5", boxID: "b", quantity: 1 })] }
    const next = cartReducer(state, updateItemByBoxID({ boxID: "a", updated: { quantity: 2 } }))
    expect(next.items[1].quantity).toBe(1)
  });

  it("does nothing when no box has that boxID", () => {
    const state = { items: [makeItem({ id: "5", boxID: "a", quantity: 1 })] }
    const next = cartReducer(state, updateItemByBoxID({ boxID: "zzz", updated: { quantity: 2 } }))
    expect(next.items).toEqual([makeItem({ id: "5", boxID: "a", quantity: 1 })])
  });
});


describe("cartSlice › clearCart", () => {
  it("empties the cart", () => { 
    const state = { items: [makeItem({ id: "1" }), makeItem({ id: "2" })] }
    const next = cartReducer(state, clearCart())
    expect(next.items).toHaveLength(0)
   });
});

describe("cartSlice › removeItem", () => {
  it("removes the item with that id", () => { 
    const state = { items: [makeItem({id:"1"})]}
    const next = cartReducer(state, removeItem({id:"1"}))
    expect(next.items.length).toBe(0)
  });
  it("leaves other items in place", () => { 
    const state = { items: ["1", "2", "3"].map((id) => makeItem({ id }))}
    const next = cartReducer(state, removeItem({id:"1"}))
    expect(next.items.length).toBe(2)
    expect(next.items[0].id).toBe("2")
    expect(next.items[1].id).toBe("3")
   });
}); 

describe("cartSlice › removeBoxItem", () => {
  it("removes only the box with that boxID", () => {
    const state = { items: [makeItem({ id: "5", boxID: "1" }), makeItem({ id: "5", boxID: "2" })]}
    const next = cartReducer(state, removeBoxItem({boxID:"2"}))
    expect(next.items[0].boxID).toBe("1")
    expect(next.items).toHaveLength(1)
  });
});

describe("cartSlice › setQuantity", () => {
  it("sets the quantity of a regular item by id", () => { 
    const state = { items: [makeItem({id:"1", quantity:1})]}
    const next = cartReducer(state, setQuantity({id:"1", quantity:2}))
    expect(next.items[0].quantity).toBe(2)
  });
  it("finds a box by boxID, not id", () => { 
    const state = { items: [makeItem({ id: "1", boxID: "1", quantity:1 }), makeItem({ id: "1", boxID: "2" })]}
    const next = cartReducer(state, setQuantity({id:"1", boxID:"1", quantity:2}))
    expect(next.items[0].quantity).toBe(2)
    expect(next.items[1].quantity).toBe(1)
   });
  it("removes the item when quantity is 0", () => { 
    const state = { items: [makeItem({ id: "1", boxID: "1", quantity: 1 }), makeItem({ id: "1", boxID: "2" })] }
    const next = cartReducer(state, setQuantity({ id: "1", boxID: "1", quantity: 0 }))
    expect(next.items).toHaveLength(1)
    expect(next.items[0].boxID).toBe("2")
  });
  it("removes the item when quantity is negative", () => { 
    const state = { items: [makeItem({ id: "1", boxID: "1", quantity: 1 }), makeItem({ id: "1", boxID: "2" })] }
    const next = cartReducer(state, setQuantity({ id: "1", boxID: "1", quantity: -1 }))
    expect(next.items).toHaveLength(1)
    expect(next.items[0].boxID).toBe("2")
   });
  it("removes a regular item (found by id) when quantity is 0", () => {
    const state = { items: [makeItem({ id: "1", quantity: 1 }), makeItem({ id: "2", quantity: 1 })] }
    const next = cartReducer(state, setQuantity({ id: "1", quantity: 0 }))
    expect(next.items).toHaveLength(1)
    expect(next.items[0].id).toBe("2")
  })
  it("does nothing for an unknown id", () => { 
    const state = { items: [makeItem({ id: "1", quantity: 1 })] }
    const next = cartReducer(state, setQuantity({ id: "12", quantity: 2 }))
    expect(next.items).toEqual([makeItem({ id: "1", quantity: 1 })])
   });
});

describe("cart selectors", () => {
  it("selectCartItems selects all items in the cart", () => {
    const state = { cart: { items: [makeItem({ id: "1" }), makeItem({ id: "2" })] } }
    const next = selectCartItems(state)
    expect(next).toEqual([makeItem({ id: "1" }), makeItem({ id: "2" })])
  })
  it("selectCartCount sums quantities", () => { 
    const state = { cart: { items: [makeItem({ id: "1", quantity: 2 }), makeItem({ id: "2", quantity:3 })] } }
    const next = selectCartCount(state)
    expect(next).toEqual(5)
   });
  it("selectCartTotal sums quantity * price", () => { 
    const state = { cart: { items: [makeItem({ id: "1", price:2, quantity: 2 }), makeItem({ id: "2", price: 3, quantity: 3 })] } }
    const next = selectCartTotal(state)
    expect(next).toBe(13)
   });
  it("both return 0 for an empty cart", () => { 
    const state = { cart: { items: [] } }
    const next = selectCartTotal(state)
    const next2 = selectCartCount(state)
    expect(next).toEqual(0)
    expect(next2).toEqual(0)
   });
});
