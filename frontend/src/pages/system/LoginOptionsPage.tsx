import { Alert, SimpleGrid, Stack, Textarea } from '@mantine/core'
import CommitProblems from '../../components/CommitProblems'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import Fieldset from '../../components/Fieldset'
import InfoTooltip from '../../components/InfoTooltip'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { numberError, quotesError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries } from '../../lib/formFields'
import { noExtensionInputProps } from '../../lib/inputProtection'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import {
  loginOptionsToOps,
  missingOperatorGroups,
  operatorGroupPath,
  operatorGroupToOps,
  parseLoginOptions,
  parseOperatorGroups,
  type LoginOptions,
  type OperatorGroup,
} from '../../lib/systemLoginForm'
import { parseUsers, userPath } from '../../lib/systemParse'
import { loginNameError } from '../../lib/systemUserForm'

export default function LoginOptionsPage() {
  const { node, rows, loaded, isError } = useQueuedConfig('system')
  const { has } = useRouterOptions()
  const groups = rows(parseOperatorGroups, (group) => operatorGroupPath(group.name))
  const users = keptEntries(rows(parseUsers, (user) => userPath(user.username)))

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <CommitProblems
        problems={missingOperatorGroups(
          users,
          keptEntries(groups).map((group) => group.name),
        )}
      />
      {has(operatorGroupPath('')) && <OperatorGroups groups={groups} />}
      <Section
        title="Settings"
        help="For logins with SSH and at the console, not for this app. One-time codes and SSH keys belong to each user, under System > Users."
      >
        <Options options={node(parseLoginOptions, ['system', 'login'])} />
      </Section>
    </LoadState>
  )
}

function Options({ options }: { options: QueuedNode<LoginOptions> }) {
  return (
    <SettingsForm<LoginOptions>
      target="Login"
      saved={options}
      committed={options.committed}
      toOps={loginOptionsToOps}
    >
      {({ values, update, submitted, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        return (
          <Stack gap="sm">
            <Fieldset legend="Sessions">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Sign out after (seconds)"
                  inputMode="numeric"
                  placeholder="never"
                  {...field('timeout')}
                  error={
                    numberError(values.timeout, 5, 604800) ??
                    (submitted &&
                      values.maxSessions.trim() &&
                      !values.timeout.trim() &&
                      'Enter the seconds too.')
                  }
                  hint="Ends sessions in which nothing is typed for this long."
                />
                <TextField
                  label="Sessions at the same time"
                  inputMode="numeric"
                  placeholder="unlimited"
                  {...field('maxSessions')}
                  error={numberError(values.maxSessions, 1, 65536)}
                  hint="Of all users together."
                />
              </SimpleGrid>
              {values.maxSessions.trim() && (
                <Alert color="red" py="xs" mt="xs">
                  When there are this many, nobody else can sign in, also not an administrator.
                </Alert>
              )}
            </Fieldset>
            <Fieldset legend="Banners">
              <Stack gap="xs">
                <BannerField
                  label="Before the login"
                  {...field('beforeLogin')}
                  hint="Everybody who reaches the login can read it."
                />
                <BannerField label="After the login" {...field('afterLogin')} />
              </Stack>
            </Fieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

interface BannerFieldProps {
  label: string
  hint?: string
  value: string
  onChange: (value: string) => void
}

function BannerField({ value, onChange, hint, ...props }: BannerFieldProps) {
  return (
    <Textarea
      rightSection={hint && <InfoTooltip text={hint} />}
      rightSectionPointerEvents="all"
      {...noExtensionInputProps}
      size="xs"
      autosize
      minRows={2}
      maxRows={12}
      placeholder="The text of VyOS"
      spellCheck={false}
      styles={{ input: { fontFamily: 'var(--font-mono)' } }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      error={quotesError(value)}
      {...props}
    />
  )
}

function OperatorGroups({ groups }: { groups: Queued<OperatorGroup>[] }) {
  return (
    <EntryList
      title="Operator groups"
      main
      help="What operators may do on the command line. You make a user an operator at System > Users."
      noun="operator group"
      rows={groups}
      path={operatorGroupPath}
      columns={[
        { label: 'Name', render: (group) => group.name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
        { label: 'Commands', render: (group) => group.commands.join(', ') || 'none', mono: true },
      ]}
      form={(group, onClose) => (
        <EntryDrawer
          noun="operator group"
          namePlaceholder="helpdesk"
          checkName={loginNameError}
          entry={group}
          blank={{ name: '', commands: [] }}
          rows={groups}
          toOps={operatorGroupToOps}
          onClose={onClose}
        >
          {({ values, update, submitted }) => (
            <ListField
              label="Allowed commands"
              required
              placeholder="show interfaces"
              value={values.commands}
              onChange={(commands) => update('commands', commands)}
              check={quotesError}
              error={submitted && values.commands.length === 0 && 'Enter a command, or the group can do nothing.'}
              hint="The start of a command: show interfaces also allows show interfaces ethernet. A * stands for any word."
            />
          )}
        </EntryDrawer>
      )}
    />
  )
}
