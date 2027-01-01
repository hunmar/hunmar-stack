"""Select jobs for a worker pool with three slots."""


def next_batch(waiting: list[str], running: int) -> list[str]:
    return waiting[:3]
