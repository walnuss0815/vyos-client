import unittest

from extract import options


def node(node_type, default=None, **children):
    return {
        "node_data": {"node_type": node_type, "default_value": default},
        **children,
    }


CACHE = "reference = " + repr(
    {
        "component_version": {"fruit": 1},
        "fruit": node(
            "other",
            apple=node(
                "tag",
                color=node("leaf", "red"),
                hidden=node("leaf"),
                seed=node("tag", size=node("leaf")),
            ),
            ghost=node("other"),
        ),
    }
)

TEMPLATES = "squashfs-root/opt/vyatta/share/vyatta-cfg/templates"
LISTING = "\n".join(
    [
        "squashfs-root/usr/bin/true",
        f"{TEMPLATES}/fruit",
        f"{TEMPLATES}/fruit/node.def",
        f"{TEMPLATES}/fruit/apple/node.def",
        f"{TEMPLATES}/fruit/apple/node.tag/color/node.def",
        f"{TEMPLATES}/fruit/apple/node.tag/seed/node.def",
        f"{TEMPLATES}/fruit/apple/node.tag/seed/node.tag/size/node.def",
        f"{TEMPLATES}/fruit/ghost",
    ]
)


class OptionsTest(unittest.TestCase):
    def test_lists_the_nodes_that_have_a_template(self):
        self.assertEqual(
            options(CACHE, LISTING),
            {
                "fruit": {"type": "other", "default": None},
                "fruit apple <v>": {"type": "tag", "default": None},
                "fruit apple <v> color": {"type": "leaf", "default": "red"},
                "fruit apple <v> seed <v>": {"type": "tag", "default": None},
                "fruit apple <v> seed <v> size": {"type": "leaf", "default": None},
            },
        )


if __name__ == "__main__":
    unittest.main()
