import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, TextInput, View } from 'react-native';
import { MANAGED_MEMORY_MAX_CONTENT_CHARS } from '@agiworkforce/types';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import type { MemoryEntry } from '@/src/features/memory/store';
import { confirmDiscardChanges } from '@/src/shared/hooks/useUnsavedChangesGuard';
import { describeMemoryDeletion } from '@/src/features/memory/deleteConfirmation';
import { keyboardAvoidingBehavior } from '@/src/features/chat/chrome/keyboardSafeComposer';
import { pickerSheetLayout, useSheetPresentation } from '@/src/shared/layout/sheetPresentation';

const MEMORY_SHEET_RADIUS = 18;

interface AddMemorySheetProps {
  editingMemory: MemoryEntry | null;
  onClose: () => void;
  onDelete?: (id: string) => void;
  onSave: (content: string, category?: string) => Promise<string | null>;
  onUpdate: (id: string, content: string) => Promise<string | null>;
  open: boolean;
  isCloud?: boolean;
}

const SAVE_FAILED_MESSAGE = 'Could not save this memory. Try again.';

export function AddMemorySheet({
  editingMemory,
  onClose,
  onDelete,
  onSave,
  onUpdate,
  open,
  isCloud = false,
}: AddMemorySheetProps) {
  const colors = useThemeColors();
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const editorSession = useRef(0);

  useEffect(() => {
    editorSession.current += 1;
    setSaving(false);
    setSaveError(null);
    if (!open) return;
    setContent(editingMemory ? editingMemory.fact : '');
  }, [editingMemory, open]);

  const presentation = useSheetPresentation();
  const layout = pickerSheetLayout(presentation, { radius: MEMORY_SHEET_RADIUS, card: 'form' });
  const isCard = presentation.kind === 'form';
  const handleChangeText = useCallback((next: string) => {
    setContent(next);
    setSaveError(null);
  }, []);

  const isEditing = editingMemory !== null;
  const canSave = content.trim().length > 0 && !saving;

  const handleClose = useCallback(() => {
    const discard = () => {
      setContent('');
      onClose();
    };
    if (content.trim() !== (editingMemory?.fact ?? '').trim()) {
      confirmDiscardChanges(discard);
    } else {
      discard();
    }
  }, [content, editingMemory, onClose]);

  const handleSave = useCallback(async () => {
    const trimmed = content.trim();
    if (!trimmed || saving) return;

    const session = editorSession.current;
    setSaving(true);
    setSaveError(null);
    let failure: string | null;
    try {
      failure =
        isEditing && editingMemory
          ? await onUpdate(editingMemory.id, trimmed)
          : await onSave(trimmed);
    } catch {
      failure = SAVE_FAILED_MESSAGE;
    }
    if (session !== editorSession.current) return;

    setSaving(false);
    if (failure) {
      setSaveError(failure);
      return;
    }
    setContent('');
    onClose();
  }, [content, editingMemory, isEditing, onClose, onSave, onUpdate, saving]);

  const handleDelete = useCallback(() => {
    if (!editingMemory || !onDelete) return;

    Alert.alert('Delete memory?', describeMemoryDeletion(editingMemory.fact, isCloud), [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          onDelete(editingMemory.id);
          setContent('');
          onClose();
        },
      },
    ]);
  }, [editingMemory, isCloud, onClose, onDelete]);

  return (
    <Modal
      animationType="fade"
      onRequestClose={handleClose}
      statusBarTranslucent
      supportedOrientations={layout.supportedOrientations}
      transparent
      visible={open}
    >
      <KeyboardAvoidingView
        behavior={keyboardAvoidingBehavior('modal')}
        testID="add-memory-backdrop"
        style={layout.backdrop}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close memory editor"
          onPress={handleClose}
          style={{
            backgroundColor: colors.scrim,
            bottom: 0,
            left: 0,
            position: 'absolute',
            right: 0,
            top: 0,
          }}
        />

        <View
          accessibilityViewIsModal
          testID="add-memory-surface"
          style={{
            ...layout.panel,
            ...layout.surface,
            backgroundColor: colors.surfaceElevated,
            paddingBottom: 20,
            paddingHorizontal: 14,
            paddingTop: isCard ? 20 : 10,
          }}
        >
          {isCard ? null : (
            <View
              testID="add-memory-grabber"
              style={{
                alignSelf: 'center',
                backgroundColor: colors.textMuted,
                borderRadius: 999,
                height: 4,
                marginBottom: 12,
                width: 36,
              }}
            />
          )}

          <Text
            style={{
              color: colors.textPrimary,
              fontSize: typeScale.callout,
              fontWeight: '700',
              marginBottom: 10,
            }}
          >
            {isEditing ? 'Edit Memory' : 'Add Memory'}
          </Text>

          <TextInput
            accessible
            accessibilityHint="Enter what AGI should remember"
            accessibilityLabel="Memory content"
            accessibilityValue={{ text: content }}
            autoCorrect={false}
            maxLength={MANAGED_MEMORY_MAX_CONTENT_CHARS}
            multiline
            onChangeText={handleChangeText}
            placeholder="What should AGI remember?"
            placeholderTextColor={colors.textMuted}
            returnKeyType="default"
            selectionColor={colors.teal}
            style={{
              backgroundColor: colors.surfaceBase,
              borderColor: colors.border,
              borderRadius: 12,
              borderWidth: 1,
              color: colors.textPrimary,
              fontSize: typeScale.subhead,
              letterSpacing: 0,
              minHeight: 118,
              paddingHorizontal: 12,
              paddingVertical: 12,
              textAlignVertical: 'top',
            }}
            value={content}
          />

          {saveError ? (
            <Text
              accessibilityLiveRegion="polite"
              accessibilityRole="alert"
              style={{ color: colors.agentError, fontSize: typeScale.caption, marginTop: 8 }}
            >
              {saveError}
            </Text>
          ) : null}

          {isEditing && onDelete ? (
            <Pressable
              accessibilityLabel="Delete memory"
              accessibilityRole="button"
              onPress={handleDelete}
              style={({ pressed }) => ({
                alignItems: 'center',
                backgroundColor: pressed ? colors.dangerBorder : colors.dangerSurface,
                borderColor: colors.dangerBorder,
                borderRadius: 12,
                borderWidth: 1,
                justifyContent: 'center',
                marginTop: 12,
                minHeight: 44,
              })}
            >
              <Text
                style={{ color: colors.agentError, fontSize: typeScale.subhead, fontWeight: '600' }}
              >
                Delete Memory
              </Text>
            </Pressable>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
            <Pressable
              accessibilityLabel="Cancel"
              accessibilityRole="button"
              onPress={handleClose}
              style={{
                alignItems: 'center',
                backgroundColor: colors.surfaceBase,
                borderColor: colors.border,
                borderRadius: 12,
                borderWidth: 1,
                flex: 1,
                justifyContent: 'center',
                minHeight: 44,
              }}
            >
              <Text
                style={{
                  color: colors.textPrimary,
                  fontSize: typeScale.subhead,
                  fontWeight: '600',
                }}
              >
                Cancel
              </Text>
            </Pressable>
            <Pressable
              accessibilityLabel={isEditing ? 'Update memory' : 'Save memory'}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSave }}
              disabled={!canSave}
              onPress={handleSave}
              style={{
                alignItems: 'center',
                backgroundColor: canSave ? colors.textPrimary : colors.surfaceHover,
                borderColor: canSave ? colors.textPrimary : colors.border,
                borderRadius: 12,
                borderWidth: 1,
                flex: 1,
                justifyContent: 'center',
                minHeight: 44,
                opacity: canSave ? 1 : 0.72,
              }}
            >
              <Text
                style={{
                  color: canSave ? colors.surfaceElevated : colors.textMuted,
                  fontSize: typeScale.subhead,
                  fontWeight: '600',
                }}
              >
                {isEditing ? 'Update' : 'Save'}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
