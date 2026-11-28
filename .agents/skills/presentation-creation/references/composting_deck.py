"""Fixture: the five-slide neighborhood composting deck, written the way the skill tells the model to write it."""
import os
import sys

SKILL_DIR = os.environ.get("SKILL_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(SKILL_DIR, "scripts"))
from deckkit import Deck  # noqa: E402

TITLES = [
    "From scraps to soil",
    "Food scraps belong in the soil, not the bin",
    "Four steps from kitchen to garden",
    "Know what goes in the bin",
    "Join your neighbors this season",
]
LAYOUTS = ["Title", "Figure and Points", "Steps", "Yes and No", "Closing"]


def build(path):
    d = Deck(palette="evergreen", title="Neighborhood composting program")
    d.title_slide(TITLES[0], "Introducing our neighborhood composting program", icon="sprout",
                  notes="Welcome everyone. Tonight we are starting a program that turns our food scraps into soil for local gardens.")
    d.figure_points(TITLES[1], "60%", "of wasted food in the US went to landfill in 2019", [
        ("bin", "Less trash", "Lighter bins and fewer pickups"),
        ("leaf", "Richer gardens", "Free compost for yards and planters"),
        ("cloud", "Cleaner air", "Less methane from the landfill"),
    ], notes="The US EPA's food waste data says about 60 percent of wasted food went to landfill in 2019. "
             "Composting ours gives us three things: less trash, better soil and cleaner air.")
    d.steps(TITLES[2], [
        ("bin", "Collect", "Keep scraps in a countertop caddy"),
        ("pin", "Drop off", "Bring them to the weekly drop-off point"),
        ("recycle", "Break down", "Volunteers turn the piles"),
        ("sprout", "Share", "Take finished compost home"),
    ], notes="Four steps, one sentence each. Add the drop-off point and the day of the week when you present.")
    d.yes_no(TITLES[3],
             ("Yes, please", ["Fruit and vegetable scraps", "Coffee grounds and filters", "Eggshells and tea bags",
                              "Leaves and plant trimmings"]),
             ("No, thanks", ["Meat, fish and bones", "Dairy, fats and oils", "Pet waste", "Plastic, even if marked compostable"]),
             notes="Walk through one example from each list. The no list matters most: it keeps pests away and the pile healthy.")
    d.closing(TITLES[4], ["Every household can take part."], actions=[
        ("person", "Sign up", "Add your household to the list"),
        ("bin", "Get a caddy", "Pick one up at the first drop-off"),
        ("handshake", "Volunteer", "Help turn the piles each month"),
    ], notes="Close with the three asks: sign up, pick up a caddy, and volunteer if you can.")
    d.save(path)
    return d


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "Neighborhood_Composting_Program.pptx"
    build(out)
    print(out)
