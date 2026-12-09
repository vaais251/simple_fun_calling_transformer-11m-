"""
v2 Dataset Generator: High phrasing diversity + 1-to-4-digit numbers + compositional
no_tool coverage, with strict zero template overlap across train / val / test.
Reuses tools.py directly for 100% ground-truth parity.
"""

import json
import random
from pathlib import Path

import tools

COMPANY_NAMES = {
    "AAPL": "Apple", "MSFT": "Microsoft", "GOOGL": "Google", "AMZN": "Amazon",
    "NVDA": "Nvidia", "TSLA": "Tesla", "META": "Meta", "NFLX": "Netflix",
    "AMD": "AMD", "INTC": "Intel", "JPM": "JPMorgan", "V": "Visa",
    "WMT": "Walmart", "BTC": "Bitcoin", "ETH": "Ethereum",
}
TICKERS = sorted(tools.ASSET_PRICES.keys())

TEMPLATES = {
    "calc": {
        "train": [
            "Calculate {expr}", "Compute {expr}", "Evaluate {expr}", "Solve {expr}",
            "What is {expr}?", "Find the value of {expr}.", "Work out {expr}.",
            "What does {expr} equal?", "Give me the result of {expr}.",
            "Calculate the result for {expr}.", "Compute the math expression {expr}.",
            "Do the arithmetic for {expr}.", "Find the answer to {expr}.",
            "Please solve {expr}.", "Quick math: {expr}", "What is the calculation for {expr}?",
        ],
        "val": [
            "Determine the value of {expr}.", "Can you compute {expr}?",
            "Tell me the result of {expr}.", "Solve this math: {expr}",
        ],
        "test": [
            "Run a quick calculation for {expr}", "Figure out {expr}",
            "Evaluate the expression {expr}.", "What do you get from {expr}?",
        ],
    },
    "compound_interest": {
        "train": [
            "If I invest {p} at {r}% for {y} years, what is the final amount?",
            "Compute the compounded value of {p} at {r}% over {y} years.",
            "Calculate compound interest for principal {p} at {r}% for {y} years.",
            "How much will {p} grow to at {r}% annual interest over {y} years?",
            "Find the future value of {p} compounded annually at {r}% for {y} years.",
            "What is {p} invested at {r}% for {y} years?",
            "Determine the compounded total of {p} at {r}% across {y} years.",
            "Invest {p} at {r}% yearly for {y} years. Final value?",
            "Grow {p} at {r}% compound interest for {y} years.",
            "What will {p} become after {y} years at {r}% interest?",
            "Calculate the final balance for {p} at {r}% over {y} years.",
            "How much is {p} worth after {y} years compounding at {r}%?",
        ],
        "val": [
            "Find the compounded amount of {p} at {r}% for {y} years.",
            "If {p} grows at {r}% per year for {y} years, what is the total?",
            "Compute future value: {p} at {r}% for {y} years.",
        ],
        "test": [
            "If {p} compounds yearly at {r}% for {y} years, how much do I end up with?",
            "What is the final compounded amount for {p} at {r}% over {y} years?",
            "Project {p} at {r}% annual compounding for {y} years.",
        ],
    },
    "pct_change": {
        "train": [
            "Calculate percent change from {old} to {new}.",
            "What is the percentage change from {old} to {new}?",
            "Find the relative change between {old} and {new}.",
            "How much percent did it change from {old} to {new}?",
            "Compute the percentage difference going from {old} to {new}.",
            "What percent change is {old} to {new}?",
            "Determine the percent growth or drop from {old} to {new}.",
            "From {old} to {new}, what is the percentage change?",
            "Calculate the relative percentage change from {old} to {new}.",
            "Measure the percent change from {old} to {new}.",
            "Going from {old} to {new}, find the percent change.",
            "What is the growth rate from {old} to {new}?",
        ],
        "val": [
            "Compute percent change from {old} to {new}.",
            "Tell me the percentage change from {old} to {new}.",
            "How much did {old} change to {new} in percent?",
        ],
        "test": [
            "Find the percentage change moving from {old} to {new}.",
            "What is the percent shift from {old} to {new}?",
            "Calculate how many percent {old} changed to {new}.",
        ],
    },
    "lookup_price": {
        "train": [
            "What is the price of {asset}?", "Check the stock price for {asset}.",
            "How much is {asset} trading at?", "Give me the current price of {asset}.",
            "What does one share of {asset} cost?", "Look up {asset}.",
            "Tell me the latest quote for {asset}.", "How much is a single unit of {asset}?",
            "Fetch the quote for {asset}.", "What is {asset} priced at right now?",
            "Check the current quote of {asset}.", "Find the market price for {asset}.",
            "How much does a single share of {asset} cost?", "Get the price of {asset}.",
        ],
        "val": [
            "What is the latest price for {asset}?",
            "Look up the current quote for {asset}.",
            "How much is one share of {asset}?",
        ],
        "test": [
            "How much does one unit of {asset} cost?",
            "Show me the current quote for {asset}.",
            "Can you check the price of {asset}?",
        ],
    },
    "multi_cost": {
        "train": [
            "How much would {n} shares of {asset} cost?",
            "Calculate the total cost of {n} shares of {asset}.",
            "What is the price for {n} units of {asset}?",
            "Find the cost to buy {n} shares of {asset}.",
            "How much money do I need for {n} shares of {asset}?",
            "Compute the total value of {n} shares of {asset}.",
            "What would {n} units of {asset} cost right now?",
            "Buy {n} shares of {asset}: what is the total?",
        ],
        "val": [
            "How much does it cost to purchase {n} shares of {asset}?",
            "Calculate the value of {n} units of {asset}.",
        ],
        "test": [
            "What is the total cost to buy {n} shares of {asset}?",
            "How much would purchasing {n} units of {asset} cost?",
        ],
    },
    "multi_pct": {
        "train": [
            "Compare {asset}'s current price against {ref} in percentage change.",
            "What is the percent change from {ref} to {asset}'s current price?",
            "If I bought {asset} at {ref}, what is my percentage return now?",
            "Calculate the percentage change from {ref} to the current price of {asset}.",
            "How much percent has {asset} moved compared to {ref}?",
            "Find the return in percent for {asset} bought at {ref}.",
        ],
        "val": [
            "Compute the percent return on {asset} from a buy price of {ref}.",
            "What is the percentage difference between {ref} and {asset}'s price?",
        ],
        "test": [
            "How much percent did {asset} change relative to {ref}?",
            "Calculate my percentage gain or loss if I bought {asset} at {ref}.",
        ],
    },
    "stats": {
        "train": [
            "Summarize the numbers {nums} with mean, median, and std.",
            "Calculate the mean, median, and standard deviation of {nums}.",
            "Find basic statistics for {nums}.", "Compute stats for {nums}.",
            "Give me the average, median, and std of {nums}.",
            "What are the mean, median, and standard deviation for {nums}?",
            "Analyze the dataset {nums} for mean, median, and std.",
            "Get summary statistics for {nums}.", "Run stats on {nums}.",
            "Compute the mean, median, and spread of {nums}.",
            "Determine mean, median, and std for the list {nums}.",
            "Show statistics for {nums}.",
        ],
        "val": [
            "Find the mean, median, and std for {nums}.",
            "Compute summary stats for {nums}.",
            "Give statistics for the numbers {nums}.",
        ],
        "test": [
            "Compute the central tendency and standard deviation for {nums}.",
            "Calculate summary statistics on {nums}.",
            "What are the stats for {nums}?",
        ],
    },
    "no_tool": {
        "train": [
            "What is the weather in {city} today?", "What time is it in {city}?",
            "Who is the president of {country}?", "What is the capital of {country}?",
            "Translate {word} into {lang}.", "Recommend a good movie about {topic}.",
            "Write a short poem about {topic}.", "Tell me a joke about {topic}.",
            "Explain how {topic} works.", "What are the rules of {sport}?",
            "Give me a recipe for {food}.", "Suggest travel tips for {city}.",
            "Who won the last {sport} championship?", "Summarize the history of {country}.",
        ],
        "val": [
            "How is the weather in {city}?", "Can you translate {word} to {lang}?",
            "Give me tips for visiting {city}.", "Describe the basic rules of {sport}.",
        ],
        "test": [
            "Explain the rules of {sport}.", "Give me travel tips for visiting {city}.",
            "What is a famous dish in {country}?", "Recommend a great book about {topic}.",
        ],
    },
}

CITIES = ["Lahore", "Islamabad", "London", "Dubai", "Tokyo", "Paris", "New York", "Istanbul", "Karachi", "Rome"]
COUNTRIES = ["Pakistan", "Italy", "Japan", "France", "Brazil", "Germany", "Spain", "Turkey", "Canada", "Egypt"]
WORDS = ["hello", "thank you", "good morning", "friend", "water", "welcome", "peace", "book"]
LANGS = ["Urdu", "French", "Spanish", "Arabic", "German", "Japanese", "Italian", "Turkish"]
TOPICS = ["rain", "space", "coding", "mountains", "music", "gravity", "oceans", "coffee", "robots", "history"]
SPORTS = ["basketball", "cricket", "football", "tennis", "chess", "volleyball", "badminton", "hockey"]
FOODS = ["biryani", "pasta", "pizza", "pancakes", "curry", "soup", "omelette", "salad"]


def _verify_zero_template_overlap():
    for cat, splits in TEMPLATES.items():
        tr, va, te = set(splits["train"]), set(splits["val"]), set(splits["test"])
        assert not (tr & va) and not (tr & te) and not (va & te), f"Template leak in {cat}!"


def _rand_num(rng):
    # Mix 1-digit, 2-digit, 3-digit, and 4-digit numbers so single-digit math never stutters
    bucket = rng.random()
    if bucket < 0.25:
        return rng.randint(1, 9)
    if bucket < 0.60:
        return rng.randint(10, 99)
    if bucket < 0.90:
        return rng.randint(100, 500)
    return rng.randint(501, 2500)


def _make_row(cat, split, rng):
    if cat == "calc":
        kind = rng.choice(["add", "sub", "mul", "div", "paren_add", "paren_sub"])
        a, b = _rand_num(rng), _rand_num(rng)
        if kind == "add":
            expr = f"{a} + {b}"
        elif kind == "sub":
            expr = f"{a} - {b}"
        elif kind == "mul":
            expr = f"{rng.randint(2, 120)} * {rng.randint(2, 40)}"
        elif kind == "div":
            d = rng.randint(2, 25)
            expr = f"{d * rng.randint(2, 40)} / {d}"
        elif kind == "paren_add":
            expr = f"({rng.randint(2, 250)} + {rng.randint(2, 250)}) * {rng.randint(2, 15)}"
        else:
            expr = f"({rng.randint(5, 250)} - {rng.randint(2, 200)}) * {rng.randint(2, 15)}"
        prompt = rng.choice(TEMPLATES["calc"][split]).format(expr=expr)
        call_str = f"calc({expr})"
        obs = tools.calc(expr)
        ans = f"The result of {expr} is {obs}."
        return {"category": cat, "prompt": prompt, "expected_calls": [call_str], "expected_answer": ans,
                "text": f"<usr>{prompt}<call>{call_str}</call><obs>{obs}</obs><ans>{ans}</ans><eos>"}

    if cat == "compound_interest":
        p = rng.choice([rng.randint(100, 999), rng.randint(1000, 15000)])
        r = round(rng.uniform(1.5, 14.5), 1)
        y = rng.randint(1, 15)
        prompt = rng.choice(TEMPLATES["compound_interest"][split]).format(p=p, r=r, y=y)
        call_str = f"compound_interest({p}, {r}, {y})"
        obs = tools.compound_interest(p, r, y)
        ans = f"After {y} years at {r}%, {p} will grow to {obs}."
        return {"category": cat, "prompt": prompt, "expected_calls": [call_str], "expected_answer": ans,
                "text": f"<usr>{prompt}<call>{call_str}</call><obs>{obs}</obs><ans>{ans}</ans><eos>"}

    if cat == "pct_change":
        old = rng.randint(10, 900)
        new = rng.randint(10, 1200)
        prompt = rng.choice(TEMPLATES["pct_change"][split]).format(old=old, new=new)
        call_str = f"pct_change({old}, {new})"
        obs = tools.pct_change(old, new)
        ans = f"The percentage change from {old} to {new} is {obs}."
        return {"category": cat, "prompt": prompt, "expected_calls": [call_str], "expected_answer": ans,
                "text": f"<usr>{prompt}<call>{call_str}</call><obs>{obs}</obs><ans>{ans}</ans><eos>"}

    if cat == "lookup_price":
        ticker = rng.choice(TICKERS)
        asset = rng.choice([ticker, COMPANY_NAMES.get(ticker, ticker)])
        prompt = rng.choice(TEMPLATES["lookup_price"][split]).format(asset=asset)
        call_str = f"lookup_price({ticker})"
        obs = tools.lookup_price(ticker)
        ans = f"The current price of {ticker} is ${obs}."
        return {"category": cat, "prompt": prompt, "expected_calls": [call_str], "expected_answer": ans,
                "text": f"<usr>{prompt}<call>{call_str}</call><obs>{obs}</obs><ans>{ans}</ans><eos>"}

    if cat == "multi_step":
        ticker = rng.choice(TICKERS)
        asset = rng.choice([ticker, COMPANY_NAMES.get(ticker, ticker)])
        price_str = tools.lookup_price(ticker)
        price_f = float(price_str)
        call1 = f"lookup_price({ticker})"

        if rng.random() < 0.55:
            n = rng.randint(2, 25)  # strictly >= 2 so 1 unit stays lookup_price
            prompt = rng.choice(TEMPLATES["multi_cost"][split]).format(n=n, asset=asset)
            call2 = f"calc({n} * {price_str})"
            obs2 = tools.calc(f"{n} * {price_str}")
            ans = f"{n} shares of {ticker} at ${price_str} each would cost ${obs2}."
        else:
            ref = round(price_f * rng.uniform(0.65, 1.35), 2)
            prompt = rng.choice(TEMPLATES["multi_pct"][split]).format(asset=asset, ref=ref)
            call2 = f"pct_change({ref}, {price_str})"
            obs2 = tools.pct_change(ref, price_f)
            ans = f"Compared to ${ref}, {ticker} at ${price_str} changed by {obs2}."

        return {"category": cat, "prompt": prompt, "expected_calls": [call1, call2], "expected_answer": ans,
                "text": f"<usr>{prompt}<call>{call1}</call><obs>{price_str}</obs><call>{call2}</call><obs>{obs2}</obs><ans>{ans}</ans><eos>"}

    if cat == "stats":
        k = rng.randint(3, 6)
        nums = [rng.randint(1, 9) if rng.random() < 0.25 else rng.randint(10, 250) for _ in range(k)]
        nums_str = ", ".join(str(x) for x in nums)
        prompt = rng.choice(TEMPLATES["stats"][split]).format(nums=nums_str)
        call_str = f"stats({nums_str})"
        obs = tools.stats(*nums)
        ans = f"For [{nums_str}], the statistics are {obs}."
        return {"category": cat, "prompt": prompt, "expected_calls": [call_str], "expected_answer": ans,
                "text": f"<usr>{prompt}<call>{call_str}</call><obs>{obs}</obs><ans>{ans}</ans><eos>"}

    # no_tool
    prompt = rng.choice(TEMPLATES["no_tool"][split]).format(
        city=rng.choice(CITIES), country=rng.choice(COUNTRIES), word=rng.choice(WORDS),
        lang=rng.choice(LANGS), topic=rng.choice(TOPICS), sport=rng.choice(SPORTS), food=rng.choice(FOODS),
    )
    ans = "I do not have a tool to answer that question."
    return {"category": "no_tool", "prompt": prompt, "expected_calls": [], "expected_answer": ans,
            "text": f"<usr>{prompt}<ans>{ans}</ans><eos>"}


def build_all_splits():
    _verify_zero_template_overlap()
    weights = [
        ("calc", 0.17), ("compound_interest", 0.15), ("pct_change", 0.14),
        ("multi_step", 0.15), ("lookup_price", 0.15), ("stats", 0.12), ("no_tool", 0.12),
    ]
    cats = [c for c, _ in weights]
    probs = [w for _, w in weights]

    out_dir = Path("data")
    out_dir.mkdir(exist_ok=True)

    for split, count, seed in [("train", 30000, 42), ("val", 3000, 101), ("test", 3000, 202)]:
        rng = random.Random(seed)
        path = out_dir / f"{split}.jsonl"
        with path.open("w", encoding="utf-8") as f:
            for _ in range(count):
                cat = rng.choices(cats, weights=probs, k=1)[0]
                f.write(json.dumps(_make_row(cat, split, rng)) + "\n")
        print(f"Wrote {count:,} rows -> {path}")

    print("Zero template overlap across train/val/test: VERIFIED!")


if __name__ == "__main__":
    build_all_splits()
