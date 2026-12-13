import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { Check, ChevronDown, Shield, ShieldCheck } from 'lucide-react-native';
import {
  TOOL_APPROVAL_POLICY_OPTIONS,
  toolApprovalPolicyOption,
  type ToolApprovalPolicy,
} from '@agiworkforce/types';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useToolApprovalPolicySync } from '@/src/features/settings/tool-approvals/useToolApprovalPolicySync';
import { useThemeColors } from '@/src/ui/theme';
import { sheetRadius, typeScale } from '@/src/ui/theme/tokens';
import { contentColumn } from '@/src/shared/layout/contentColumn';

const SHEET_TITLE = 'Tool approvals';
const CHIP_PREFIX = 'Approvals';
const SCOPE_NOTE = 'Applies to every chat and session on this account.';
const AUTONOMOUS: ToolApprovalPolicy = 'autonomous';
const META_ROW_HEIGHT = 24;
const TRAILING_HIT_SLOP = { top: 10, bottom: 10, left: 8, right: 8 };

export function ComposerApprovalModeControl() {
  const colors = useThemeColors();
  const { policy, autonomyForbidden, status, error, ready, canRetry, select, retry } =
    useToolApprovalPolicySync();
  const [open, setOpen] = useState(false);
  if (status === 'local' || !ready) return null;

  const busy = status === 'loading' || status === 'saving';
  const applied = toolApprovalPolicyOption(policy);
  const options = TOOL_APPROVAL_POLICY_OPTIONS.filter(
    (option) => option.policy !== AUTONOMOUS || !autonomyForbidden,
  );
  const Glyph = policy === AUTONOMOUS ? Shield : ShieldCheck;
  const chipLabel = `${CHIP_PREFIX}: ${applied.shortLabel}`;

  return (
    <>
      <PressableBox
        testID="chat.approval-mode"
        onPress={() => setOpen(true)}
        disabled={status === 'loading'}
        accessibilityRole="button"
        accessibilityLabel={`${SHEET_TITLE}: ${applied.label}`}
        accessibilityHint="Choose when AGI asks before it acts"
        accessibilityState={{ disabled: status === 'loading', busy }}
        hitSlop={TRAILING_HIT_SLOP}
        style={{
          minHeight: META_ROW_HEIGHT,
          flexShrink: 1,
          minWidth: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: 4,
          opacity: status === 'loading' ? 0.5 : 1,
        }}
      >
        {busy ? <LoadingIndicator size="small" /> : <Glyph size={14} color={colors.textMuted} />}
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            color: colors.textSecondary,
            fontSize: typeScale.caption,
            fontWeight: '600',
          }}
        >
          {status === 'error' ? `${chipLabel} · Not synced` : chipLabel}
        </Text>
        <ChevronDown size={14} color={colors.textMuted} />
      </PressableBox>

      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
        accessibilityViewIsModal
      >
        <PressableBox
          testID="chat.approval-mode.backdrop"
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={() => setOpen(false)}
          style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }}
        >
          <View
            testID="chat.approval-mode.sheet"
            style={{
              ...contentColumn('reading'),
              borderTopLeftRadius: sheetRadius,
              borderTopRightRadius: sheetRadius,
              backgroundColor: colors.surfaceBase,
              borderWidth: 1,
              borderColor: colors.border,
              paddingHorizontal: 16,
              paddingTop: 18,
              paddingBottom: 28,
              gap: 4,
            }}
          >
            <Text
              accessibilityRole="header"
              style={{
                color: colors.textPrimary,
                fontSize: typeScale.headline,
                fontWeight: '700',
                marginBottom: 6,
              }}
            >
              {SHEET_TITLE}
            </Text>
            {options.map((option) => {
              const selected = option.policy === policy;
              return (
                <PressableBox
                  key={option.policy}
                  testID={`chat.approval-mode.${option.policy}`}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityHint={option.hint}
                  accessibilityState={{ selected, disabled: busy }}
                  disabled={busy}
                  onPress={() => {
                    if (!selected) select(option.policy);
                    setOpen(false);
                  }}
                  style={{
                    minHeight: 56,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 8,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: colors.textPrimary,
                        fontSize: typeScale.body,
                        fontWeight: '600',
                      }}
                    >
                      {option.label}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: typeScale.subhead }}>
                      {option.hint}
                    </Text>
                  </View>
                  {selected ? <Check size={20} color={colors.textPrimary} /> : null}
                </PressableBox>
              );
            })}
            {error ? (
              <Text style={{ color: colors.agentError, fontSize: typeScale.subhead }}>{error}</Text>
            ) : null}
            {canRetry ? (
              <PressableBox
                accessibilityRole="button"
                accessibilityLabel="Retry loading approval default"
                onPress={retry}
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <Text style={{ color: colors.textPrimary, fontSize: typeScale.body }}>Retry</Text>
              </PressableBox>
            ) : null}
            <Text style={{ color: colors.textMuted, fontSize: typeScale.subhead, marginTop: 6 }}>
              {SCOPE_NOTE}
            </Text>
          </View>
        </PressableBox>
      </Modal>
    </>
  );
}
