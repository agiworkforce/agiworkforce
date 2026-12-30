import { useState } from 'react';
import { TextInput, View } from 'react-native';
import {
  CURRENCY_TABLE_AMOUNT_COLUMN,
  CURRENCY_TABLE_NAME_COLUMN,
  convertCurrencyField,
  groupedNumberText,
  plainNumberInput,
  type CurrencyConverterView,
  type CurrencyTableView,
} from '@agiworkforce/types';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { chatTypography, radii, spacing } from '@/src/ui/theme/tokens';
import { numberKeyboard } from '@/src/shared/utils/numberKeyboard';
import { withDecimalPoint } from '@/src/shared/utils/typedNumber';

const TOUCH_TARGET = 44;
const NAME_COLUMN_FLEX = 3;
const AMOUNT_COLUMN_FLEX = 3;
const RATE_COLUMN_FLEX = 2;

type Side = 'from' | 'to';

export function currencyFieldLabel(code: string): string {
  return `Amount in ${code}`;
}

function AmountField({
  code,
  value,
  digits,
  editing,
  onEdit,
  onChange,
}: {
  code: string;
  value: string;
  digits: number;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onChange: (value: string) => void;
}) {
  const colors = useThemeColors();
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: TOUCH_TARGET,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        paddingHorizontal: spacing.md,
        borderRadius: radii.lg,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceBase,
      }}
    >
      <TextInput
        accessibilityLabel={currencyFieldLabel(code)}
        value={editing ? value : groupedNumberText(value, digits)}
        keyboardType={numberKeyboard('decimal-pad')}
        onFocus={() => onEdit(true)}
        onBlur={() => onEdit(false)}
        onChangeText={(next) => onChange(plainNumberInput(withDecimalPoint(next)))}
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: TOUCH_TARGET,
          color: colors.textPrimary,
          fontSize: chatTypography.body.fontSize,
          fontVariant: ['tabular-nums'],
        }}
      />
      <Text
        importantForAccessibility="no"
        style={{ ...chatTypography.body, color: colors.textSecondary }}
      >
        {code}
      </Text>
    </View>
  );
}

function Converter({ converter }: { converter: CurrencyConverterView }) {
  const [values, setValues] = useState({ from: converter.fromValue, to: converter.toValue });
  const [editing, setEditing] = useState<Side | null>(null);
  const edit = (side: Side) => (next: boolean) =>
    setEditing((current) => (next ? side : current === side ? null : current));

  return (
    <View testID="currency-converter" style={{ flexDirection: 'row', gap: spacing.md }}>
      <AmountField
        code={converter.from}
        value={values.from}
        digits={converter.fromDigits}
        editing={editing === 'from'}
        onEdit={edit('from')}
        onChange={(from) =>
          setValues({ from, to: convertCurrencyField(from, converter.rate, converter.toDigits) })
        }
      />
      <AmountField
        code={converter.to}
        value={values.to}
        digits={converter.toDigits}
        editing={editing === 'to'}
        onEdit={edit('to')}
        onChange={(to) =>
          setValues({
            to,
            from: convertCurrencyField(to, 1 / converter.rate, converter.fromDigits),
          })
        }
      />
    </View>
  );
}

export function CurrencyCard({ view }: { view: CurrencyTableView }) {
  const colors = useThemeColors();
  const body = { ...chatTypography.body, color: colors.textPrimary };
  const figure = {
    ...body,
    minWidth: 0,
    fontVariant: ['tabular-nums' as const],
    textAlign: 'right' as const,
  };
  const name = { ...body, flex: NAME_COLUMN_FLEX, minWidth: 0 };
  const amount = { ...figure, flex: AMOUNT_COLUMN_FLEX };
  const rate = { ...figure, flex: RATE_COLUMN_FLEX };
  const row = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.md,
    paddingVertical: spacing.sm,
  };
  return (
    <View
      testID="currency-card"
      accessibilityLabel={view.label}
      style={{ gap: spacing.md, marginVertical: spacing.sm }}
    >
      <Text selectable style={body}>
        {view.lead}
      </Text>
      <View testID="currency-table">
        <View
          accessibilityRole="header"
          style={{ ...row, borderBottomWidth: 1, borderBottomColor: colors.border }}
        >
          <Text style={{ ...name, fontWeight: '600' }}>{CURRENCY_TABLE_NAME_COLUMN}</Text>
          <Text style={{ ...amount, fontWeight: '600' }}>{CURRENCY_TABLE_AMOUNT_COLUMN}</Text>
          <Text style={{ ...rate, fontWeight: '600' }}>{view.rateColumn}</Text>
        </View>
        {view.rows.map((entry, index) => (
          <View
            key={entry.code}
            testID="currency-row"
            accessible
            accessibilityLabel={`${entry.name}, ${entry.amount}, ${view.rateColumn} ${entry.rate}`}
            style={{
              ...row,
              borderBottomWidth: index === view.rows.length - 1 ? 0 : 1,
              borderBottomColor: colors.border,
            }}
          >
            <Text style={name}>
              {entry.flag ? `${entry.flag} ` : ''}
              {entry.name}
            </Text>
            <Text selectable style={amount}>
              {entry.amount}
            </Text>
            <Text selectable style={rate}>
              {entry.rate}
            </Text>
          </View>
        ))}
      </View>
      <Converter converter={view.converter} />
      <Text style={{ ...chatTypography.body, color: colors.textSecondary }}>{view.source}</Text>
    </View>
  );
}
