import re

with open("src/data/charactersSpec.ts", "r") as f:
    content = f.read()

# Let's find all character grid definitions and inspect/fix rows 0 to 8 where head/hair is drawn.
# Specifically, replace patterns like 'eassksssskssae' or rows with internal '.' inside solid hair/head blocks with solid color characters.
# In BASE_PALETTE: 's' is skin, 'a' is accent, 'k' is eyes, 'p' is cheeks.
# If a row in the head area (e.g. rows 1 to 7) has '.' surrounded by hair chars, fill it in.

print("Analyzing character grids...")
