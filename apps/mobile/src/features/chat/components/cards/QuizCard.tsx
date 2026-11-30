import { useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import type { QuizCardBody, QuizQuestion } from '@agiworkforce/types';
import { Button } from '@/components/ui/Button';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { FULL_SCREEN_TOUCH_TARGET } from '@/src/features/chat/chrome/fullScreenChrome';
import { useThemeColors } from '@/src/ui/theme';
import { radii, spacing, typeScale } from '@/src/ui/theme/tokens';

const MODES = [
  { id: 'quiz', label: 'Quiz' },
  { id: 'flashcards', label: 'Flashcards' },
] as const;

function correctAnswer(question: QuizQuestion): string {
  return question.options.find((option) => option.id === question.correctOptionId)?.text ?? '';
}

function QuizMode({ body }: { body: QuizCardBody }) {
  const colors = useThemeColors();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [hintShown, setHintShown] = useState(false);
  const total = body.questions.length;
  const question = body.questions[index];

  if (!question) {
    const score = body.questions.filter(
      (entry) => answers.get(entry.id) === entry.correctOptionId,
    ).length;
    return (
      <View style={[styles.content, styles.center]}>
        <Text accessibilityRole="header" style={[styles.score, { color: colors.textPrimary }]}>
          {score} / {total}
        </Text>
        <Text style={[styles.centerText, { color: colors.textSecondary }]}>
          {score === total
            ? 'Every answer right.'
            : score >= total / 2
              ? 'Good work. Review the ones you missed and try again.'
              : 'Try another round. The explanations show why each answer is right.'}
        </Text>
        <Button
          title="Try again"
          onPress={() => {
            setAnswers(new Map());
            setIndex(0);
            setHintShown(false);
          }}
        />
      </View>
    );
  }

  const chosen = answers.get(question.id);
  const answered = chosen !== undefined;
  const right = chosen === question.correctOptionId;
  const feedbackFor = (optionId: string) =>
    optionId === question.correctOptionId
      ? 'Correct.'
      : `Not quite. The answer is ${correctAnswer(question)}.`;

  return (
    <View style={styles.content}>
      <Text style={[styles.detail, { color: colors.textMuted }]}>
        Question {index + 1} of {total}
      </Text>
      <Text accessibilityRole="header" style={[styles.prompt, { color: colors.textPrimary }]}>
        {question.prompt}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={question.prompt} style={styles.list}>
        {question.options.map((option) => {
          const isCorrect = answered && option.id === question.correctOptionId;
          const isWrongChoice = answered && option.id === chosen && !isCorrect;
          const optionColors = isCorrect
            ? { borderColor: colors.successBorder, backgroundColor: colors.successSurface }
            : isWrongChoice
              ? { borderColor: colors.dangerBorder, backgroundColor: colors.dangerSurface }
              : { borderColor: colors.border };
          return (
            <PressableBox
              key={option.id}
              accessibilityRole="radio"
              accessibilityLabel={option.text}
              accessibilityState={{ checked: option.id === chosen, disabled: answered }}
              disabled={answered}
              onPress={() => {
                setAnswers((current) =>
                  current.has(question.id) ? current : new Map(current).set(question.id, option.id),
                );
                AccessibilityInfo.announceForAccessibility(feedbackFor(option.id));
              }}
              style={({ pressed }) => [
                styles.option,
                optionColors,
                pressed && { backgroundColor: colors.surfaceHover },
              ]}
            >
              <Text style={{ color: colors.textPrimary }}>{option.text}</Text>
            </PressableBox>
          );
        })}
      </View>
      {!answered && question.hint ? (
        hintShown ? (
          <Text style={{ color: colors.textSecondary }}>Hint: {question.hint}</Text>
        ) : (
          <Button
            title="Show a hint"
            variant="ghost"
            style={styles.start}
            onPress={() => setHintShown(true)}
          />
        )
      ) : null}
      {answered ? (
        <View style={[styles.feedback, { backgroundColor: colors.surfaceHover }]}>
          <Text
            style={[styles.emphasis, { color: right ? colors.agentSuccess : colors.agentError }]}
          >
            {feedbackFor(chosen)}
          </Text>
          <Text style={{ color: colors.textSecondary }}>{question.explanation}</Text>
        </View>
      ) : null}
      <Button
        title={index + 1 === total ? 'See score' : 'Next'}
        style={styles.end}
        disabled={!answered}
        onPress={() => {
          setIndex(index + 1);
          setHintShown(false);
        }}
      />
    </View>
  );
}

function FlashcardMode({ body }: { body: QuizCardBody }) {
  const colors = useThemeColors();
  const [position, setPosition] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const total = body.questions.length;
  const index = position % total;
  const question = body.questions[index]!;

  const move = (direction: number) => {
    setPosition((index + direction + total) % total);
    setFlipped(false);
  };

  return (
    <View style={styles.content}>
      <Text style={[styles.detail, { color: colors.textMuted }]}>
        Card {index + 1} of {total}
      </Text>
      <PressableBox
        accessibilityRole="button"
        accessibilityLabel={
          flipped
            ? `${correctAnswer(question)}. ${question.explanation} Show the question.`
            : `${question.prompt} Show the answer.`
        }
        onPress={() => setFlipped((current) => !current)}
        style={({ pressed }) => [
          styles.flashcard,
          {
            borderColor: colors.border,
            backgroundColor: pressed ? colors.surfaceHover : colors.surfaceBase,
          },
        ]}
      >
        <Text style={[styles.prompt, styles.centerText, { color: colors.textPrimary }]}>
          {flipped ? correctAnswer(question) : question.prompt}
        </Text>
        <Text style={[styles.centerText, { color: colors.textSecondary }]}>
          {flipped ? question.explanation : 'Tap to turn over'}
        </Text>
      </PressableBox>
      <View style={styles.pager}>
        <Button title="Previous" variant="ghost" onPress={() => move(-1)} />
        <Button title="Next" variant="ghost" onPress={() => move(1)} />
      </View>
    </View>
  );
}

export function QuizCard({ body }: { body: QuizCardBody }) {
  const colors = useThemeColors();
  const [mode, setMode] = useState(body.initialMode);

  return (
    <View
      testID="interactive-card-quiz"
      style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
    >
      <View style={[styles.heading, { borderColor: colors.border }]}>
        <Text accessibilityRole="header" style={[styles.prompt, { color: colors.textPrimary }]}>
          {body.title}
        </Text>
        {body.description ? (
          <Text style={[styles.detail, { color: colors.textSecondary }]}>{body.description}</Text>
        ) : null}
        <View accessibilityRole="tablist" accessibilityLabel="View" style={styles.modes}>
          {MODES.map(({ id, label }) => (
            <PressableBox
              key={id}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: mode === id }}
              onPress={() => setMode(id)}
              style={({ pressed }) => [
                styles.mode,
                mode === id
                  ? { backgroundColor: colors.textPrimary }
                  : pressed && { backgroundColor: colors.surfaceHover },
              ]}
            >
              <Text
                style={[
                  styles.detail,
                  styles.emphasis,
                  { color: mode === id ? colors.surfaceElevated : colors.textSecondary },
                ]}
              >
                {label}
              </Text>
            </PressableBox>
          ))}
        </View>
      </View>
      {mode === 'quiz' ? <QuizMode body={body} /> : <FlashcardMode body={body} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: spacing.md, borderRadius: radii.xl, borderWidth: 1, overflow: 'hidden' },
  heading: { borderBottomWidth: 1, gap: spacing.xs, padding: spacing.lg },
  content: { gap: spacing.sm, padding: spacing.lg },
  list: { gap: spacing.sm },
  prompt: { fontSize: typeScale.callout, fontWeight: '600' },
  detail: { fontSize: typeScale.caption },
  emphasis: { fontWeight: '600' },
  score: { fontSize: typeScale.headline, fontWeight: '600', fontVariant: ['tabular-nums'] },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  mode: {
    minHeight: FULL_SCREEN_TOUCH_TARGET,
    borderRadius: radii.md,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  option: {
    minHeight: FULL_SCREEN_TOUCH_TARGET,
    justifyContent: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  feedback: { padding: spacing.md, borderRadius: radii.lg, gap: spacing.xs },
  flashcard: {
    minHeight: FULL_SCREEN_TOUCH_TARGET * 3,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  pager: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  start: { alignSelf: 'flex-start' },
  end: { alignSelf: 'flex-end' },
  center: { alignItems: 'center' },
  centerText: { textAlign: 'center' },
});
