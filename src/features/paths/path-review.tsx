import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { pathPlanSchema, type PathPlan, type PlannedModule } from '@/domain/paths';
import { AppText, Button, Field, Notice, Stack } from '@/ui/primitives';
import { BottomSheet, CircleButton, Symbol, TextLink, pageStyles } from '@/ui/repartee';
import { fonts, useTheme } from '@/ui/theme';

export function PathOffer({
  plan,
  disabled,
  onAccept,
  onDecline,
}: {
  plan: PathPlan;
  disabled: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Stack>
      <AppText kind="heading">
        That’s a few ideas in a row. Want to take them one at a time?
      </AppText>
      {[
        {
          title: 'Make it a path',
          detail: `${plan.modules.length} short modules, starting with ${plan.modules[0]!.name}`,
          onPress: onAccept,
          suggested: true,
        },
        {
          title: 'Keep it as one agent',
          detail: `Talk about ${plan.name} directly`,
          onPress: onDecline,
          suggested: false,
        },
      ].map(({ title, detail, onPress, suggested }) => (
        <Pressable
          key={title}
          accessibilityRole="button"
          accessibilityLabel={title}
          disabled={disabled}
          onPress={onPress}
          style={({ pressed }) => ({
            padding: 16,
            borderRadius: 18,
            borderWidth: 1,
            borderColor: suggested ? colors.accent : colors.outline,
            backgroundColor: colors.surface,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            opacity: pressed || disabled ? 0.65 : 1,
          })}
        >
          <View style={{ flex: 1, gap: 3 }}>
            {suggested && (
              <AppText kind="caption" style={{ color: colors.accent }}>
                Suggested
              </AppText>
            )}
            <AppText style={{ fontFamily: fonts.serifRegular, fontSize: 20, lineHeight: 25 }}>
              {title}
            </AppText>
            <AppText kind="caption" muted>
              {detail}
            </AppText>
          </View>
          <Symbol
            name="arrow-forward"
            size={18}
            color={suggested ? colors.accent : colors.secondary}
          />
        </Pressable>
      ))}
    </Stack>
  );
}

export function PathReview({
  plan,
  notes,
  hasAttachments,
  error,
  onChange,
  onCreate,
  onRefine,
  refineLabel,
  startsWithExistingAgent = false,
}: {
  plan: PathPlan;
  notes: boolean;
  hasAttachments: boolean;
  error: string;
  onChange: (plan: PathPlan) => boolean;
  onCreate: () => void;
  onRefine: () => void;
  refineLabel: string;
  startsWithExistingAgent?: boolean;
}) {
  const { colors } = useTheme();
  const [reorder, setReorder] = useState(false);
  const [edit, setEdit] = useState<{ index: number; module: PlannedModule } | null>(null);
  const [editError, setEditError] = useState('');
  const changeModule = (index: number, module: PlannedModule) => {
    const parsed = pathPlanSchema.safeParse({
      ...plan,
      modules: plan.modules.map((item, position) => (position === index ? module : item)),
    });
    if (!parsed.success) {
      setEditError('Fill in each field and give every module a distinct name.');
      return false;
    }
    return onChange(parsed.data);
  };
  const firstEditable = startsWithExistingAgent ? 1 : 0;
  const move = (from: number, to: number) => {
    const modules = [...plan.modules];
    const [module] = modules.splice(from, 1);
    modules.splice(to, 0, module!);
    onChange({ ...plan, modules });
  };
  return (
    <>
      <View style={{ gap: 8 }}>
        <AppText kind="caption" style={{ color: colors.accent }}>
          {plan.area} · Path
        </AppText>
        <AppText kind="title">{plan.name}</AppText>
        <AppText muted>{plan.objective}</AppText>
      </View>
      <View>
        <View style={pageStyles.spread}>
          <AppText kind="caption" muted>
            {plan.modules.length} modules
          </AppText>
          {plan.modules.length - firstEditable > 1 && (
            <TextLink
              label={reorder ? 'Done reordering' : 'Reorder'}
              onPress={() => setReorder(!reorder)}
            />
          )}
        </View>
        {plan.modules.map((module, index) => (
          <View key={index} style={[styles.row, { borderColor: colors.border }]}>
            <AppText kind="caption" muted style={{ minWidth: 20 }}>
              {index + 1}
            </AppText>
            {index < firstEditable ? (
              <View style={{ flex: 1, paddingVertical: 7, gap: 2 }}>
                <AppText style={{ fontFamily: fonts.medium }}>{module.name}</AppText>
                <AppText kind="caption" muted>
                  Existing agent
                </AppText>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Edit ${module.name}`}
                style={({ pressed }) => ({
                  flex: 1,
                  paddingVertical: 7,
                  gap: 2,
                  opacity: pressed ? 0.6 : 1,
                })}
                onPress={() => {
                  setEditError('');
                  setEdit({ index, module });
                }}
              >
                <AppText style={{ fontFamily: fonts.medium }}>{module.name}</AppText>
                <AppText kind="caption" muted>
                  {module.skipped
                    ? 'Skipped'
                    : module.optional
                      ? module.intention === 'refresh'
                        ? 'Refresh · you may know this'
                        : 'Optional'
                      : module.objective}
                </AppText>
              </Pressable>
            )}
            {index < firstEditable ? null : reorder ? (
              <View style={{ flexDirection: 'row' }}>
                {index > firstEditable && (
                  <CircleButton
                    icon="chevron-up"
                    label={`Move ${module.name} up`}
                    onPress={() => move(index, index - 1)}
                  />
                )}
                {index < plan.modules.length - 1 && (
                  <CircleButton
                    icon="chevron-down"
                    label={`Move ${module.name} down`}
                    onPress={() => move(index, index + 1)}
                  />
                )}
              </View>
            ) : module.optional || module.skipped ? (
              <TextLink
                label={module.skipped ? 'Restore' : 'Skip'}
                onPress={() => changeModule(index, { ...module, skipped: !module.skipped })}
              />
            ) : (
              <Symbol name="chevron-forward" size={15} color={colors.secondary} />
            )}
          </View>
        ))}
      </View>
      {(notes || hasAttachments) && (
        <AppText kind="caption" muted>
          Your reference material goes into the first module’s Brief & notes.
        </AppText>
      )}
      {Boolean(error) && <Notice title="Could not save the path">{error}</Notice>}
      <Stack>
        <Button label="Create path" onPress={onCreate} />
        <Button label={refineLabel} variant="secondary" onPress={onRefine} />
      </Stack>
      <BottomSheet label="module editor" visible={Boolean(edit)} onClose={() => setEdit(null)}>
        {edit && (
          <>
            <AppText kind="heading">Edit module {edit.index + 1}</AppText>
            <Field
              label="Module name"
              value={edit.module.name}
              maxLength={120}
              onChangeText={(name) => setEdit({ ...edit, module: { ...edit.module, name } })}
            />
            <Field
              label="Purpose"
              value={edit.module.objective}
              maxLength={500}
              multiline
              onChangeText={(objective) =>
                setEdit({ ...edit, module: { ...edit.module, objective } })
              }
            />
            <Field
              label="First conversation"
              value={edit.module.focus}
              maxLength={500}
              multiline
              onChangeText={(focus) => setEdit({ ...edit, module: { ...edit.module, focus } })}
            />
            {Boolean(editError || error) && (
              <Notice title="Could not save the module">{editError || error}</Notice>
            )}
            <Button
              label="Save module"
              onPress={() => {
                if (changeModule(edit.index, edit.module)) setEdit(null);
              }}
            />
          </>
        )}
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 56,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 3,
  },
});
