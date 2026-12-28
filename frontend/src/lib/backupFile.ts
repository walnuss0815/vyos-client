import { MASK_PLACEHOLDER } from './masking'

/** The version of VyOS that wrote a configuration file. VyOS writes it at the
 * very end, so a file without it is incomplete. */
export function backupRelease(content: string): string | undefined {
  return /config-version: "[^"]+".*\s+\S+ Release version: (\S+)(?: \*\/)?\s*$/.exec(content)?.[1]
}

/** Why a file can't be restored. */
export function backupFileError(content: string): string | undefined {
  if (content.includes(MASK_PLACEHOLDER)) {
    return 'Passwords and keys are masked in this file, as in every download from the Config Tree. Choose a backup from this page or a copy of /config/config.boot.'
  }
  if (/^\s*(set|delete) /.test(content)) {
    return "This file contains commands and isn't a backup. Choose a backup from this page or a copy of /config/config.boot."
  }
  if (!backupRelease(content)) {
    return "This isn't a complete VyOS configuration: the version at its end is missing. Choose a backup from this page or a copy of /config/config.boot."
  }
}
