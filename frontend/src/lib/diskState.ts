import type { Disk } from './vyosApi'

/** Whether the disk has little of its life left, by its own count. */
export const isWornOut = ({ percentageUsed = 0 }: Disk) => percentageUsed >= 90
