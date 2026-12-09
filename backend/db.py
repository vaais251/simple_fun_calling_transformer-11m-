from pymongo import MongoClient

from config import settings

client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=5000)
db = client[settings.mongodb_db]

users_col = db["users"]
predictions_col = db["predictions"]
metrics_col = db["model_metrics"]
raw_records_col = db["raw_records"]


def init_db_indexes() -> None:
    users_col.create_index("email", unique=True)
    predictions_col.create_index([("user_id", 1), ("created_at", -1)])
    metrics_col.create_index([("model_version", 1), ("evaluated_at", -1)])
