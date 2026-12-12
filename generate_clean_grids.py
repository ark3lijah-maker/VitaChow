import re

# We will generate solid, professional, non-silly 20x22 pixel art grids for all characters 1-35.
# Every character will have solid hair/hat/helm, clean face, solid torso, and legs with zero internal holes.

BASE_PALETTE = {
  's': '#FCD088',
  'a': '#E6A756',
  'e': '#E6A756',
  'p': '#F48FB1',
  'k': '#231815',
  'm': '#D97757',
  'b': '#5C3A21',
  'B': '#8C5832',
  'w': '#F8FAFC',
}

print("Grid generator ready.")
