"""Small shared helpers."""


def inr(amount: float) -> str:
    """Format rupees with Indian digit grouping, e.g. ₹1,34,995."""
    digits = str(int(round(amount)))
    if len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        digits = ",".join(groups) + "," + tail
    return f"₹{digits}"
