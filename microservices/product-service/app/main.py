"""Product microservice (Flask) - NT548 Lab02."""
import os

from flask import Flask, jsonify, request


def create_app():
    app = Flask(__name__)

    products = {
        1: {"id": 1, "name": "Laptop", "price": 1500.0, "stock": 10},
        2: {"id": 2, "name": "Mouse", "price": 25.5, "stock": 100},
    }
    state = {"next_id": 3}

    @app.get("/health")
    def health():
        return jsonify(status="UP", service="product-service",
                       version=os.getenv("APP_VERSION", "dev"))

    @app.get("/api/products")
    def list_products():
        return jsonify(list(products.values()))

    @app.get("/api/products/<int:product_id>")
    def get_product(product_id):
        product = products.get(product_id)
        if product is None:
            return jsonify(error="Product not found"), 404
        return jsonify(product)

    @app.post("/api/products")
    def create_product():
        data = request.get_json(silent=True) or {}
        error = validate_product(data)
        if error:
            return jsonify(error=error), 400
        pid = state["next_id"]
        state["next_id"] += 1
        products[pid] = {"id": pid, "name": data["name"],
                         "price": float(data["price"]), "stock": int(data.get("stock", 0))}
        return jsonify(products[pid]), 201

    @app.delete("/api/products/<int:product_id>")
    def delete_product(product_id):
        if products.pop(product_id, None) is None:
            return jsonify(error="Product not found"), 404
        return "", 204

    return app


def validate_product(data):
    """Trả về chuỗi lỗi nếu dữ liệu không hợp lệ, ngược lại None."""
    if not isinstance(data.get("name"), str) or not data["name"].strip():
        return "name is required"
    try:
        price = float(data.get("price"))
    except (TypeError, ValueError):
        return "price must be a number"
    if price < 0:
        return "price must be >= 0"
    return None


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")))  # nosec B104
