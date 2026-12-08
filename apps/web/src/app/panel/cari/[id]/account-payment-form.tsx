'use client';

import { formatTRY } from '@kuzhan/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { Catalog } from '@/lib/types';
import { payAccountAction } from '../../_lib/actions';
import {
  Field,
  FormMessage,
  IdempotencyField,
  Input,
  Select,
  SubmitButton,
  useFormAction,
} from '../../_components/form';

export function AccountPaymentForm({
  accountId,
  balanceKurus,
  methods,
}: {
  accountId: string;
  balanceKurus: number;
  methods: Catalog['paymentMethods'];
}) {
  const { state, onSubmit, pending } = useFormAction(payAccountAction);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tahsilat al</CardTitle>
      </CardHeader>
      <CardContent>
        <form key={state.nonce} onSubmit={onSubmit} className="flex flex-col gap-3">
          <input type="hidden" name="accountId" value={accountId} />
          <IdempotencyField />
          <Field label="Tutar (TL)" hint={`Bakiye ${formatTRY(balanceKurus)}`}>
            <Input
              name="amount"
              inputMode="decimal"
              required
              defaultValue={(balanceKurus / 100).toFixed(2).replace('.', ',')}
            />
          </Field>
          <Field label="Yöntem">
            <Select name="paymentMethodId" required>
              {methods.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Not (isteğe bağlı)">
            <Input name="note" maxLength={300} />
          </Field>
          <FormMessage state={state} />
          <SubmitButton pending={pending}>Tahsilatı kaydet</SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
