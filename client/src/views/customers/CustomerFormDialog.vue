<script setup lang="ts">
import { ref, watch } from 'vue'
import { customersApi } from '@/api'
import { useFieldErrors } from '@/composables/useFieldErrors'
import { useNotifyStore } from '@/stores/notify'
import type { Customer, CustomerInput } from '@/types/api'
import { rules } from '@/utils/validation'

const props = defineProps<{
  /** Existing customer to edit; omit to create. */
  customer?: Customer | null
}>()

const emit = defineEmits<{
  saved: [customer: Customer]
}>()

const open = defineModel<boolean>({ required: true })

const notify = useNotifyStore()
const { fieldErrors, clear, handle } = useFieldErrors()
const form = ref<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const saving = ref(false)

const blank = (): CustomerInput => ({
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  dateOfBirth: '',
  address: { line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US' },
})

const model = ref<CustomerInput>(blank())

watch(open, (isOpen) => {
  if (!isOpen) return
  clear()
  const c = props.customer
  model.value = c
    ? {
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email,
        phone: c.phone,
        dateOfBirth: c.dateOfBirth,
        address: { ...c.address },
      }
    : blank()
})

async function save(): Promise<void> {
  const result = await form.value?.validate()
  if (!result?.valid) return
  saving.value = true
  clear()
  try {
    const input = {
      ...model.value,
      address: { ...model.value.address, state: model.value.address.state.toUpperCase() },
    }
    const saved = props.customer
      ? await customersApi.update(props.customer.id, { ...input, concurrencyStamp: props.customer.concurrencyStamp })
      : await customersApi.create(input)
    notify.success(props.customer ? 'Customer updated' : `Customer ${saved.customerNumber} created`)
    emit('saved', saved)
    open.value = false
  } catch (err) {
    handle(err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="720" persistent>
    <v-card :title="customer ? 'Edit customer' : 'New customer'">
      <v-form ref="form" @submit.prevent="save">
        <v-card-text>
          <v-row dense>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="model.firstName"
                label="First name"
                :rules="[rules.required('First name')]"
                :error-messages="fieldErrors.firstName"
                autofocus
              />
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="model.lastName"
                label="Last name"
                :rules="[rules.required('Last name')]"
                :error-messages="fieldErrors.lastName"
              />
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="model.email"
                label="Email"
                type="email"
                :rules="[rules.required('Email'), rules.email()]"
                :error-messages="fieldErrors.email"
              />
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field v-model="model.phone" label="Phone" :error-messages="fieldErrors.phone" />
            </v-col>
            <v-col cols="12" sm="6">
              <v-text-field
                v-model="model.dateOfBirth"
                label="Date of birth"
                type="date"
                :rules="[rules.required('Date of birth')]"
                :error-messages="fieldErrors.dateOfBirth"
              />
            </v-col>
            <v-col cols="12"><div class="text-title-small mt-2">Address</div></v-col>
            <v-col cols="12" sm="8">
              <v-text-field
                v-model="model.address.line1"
                label="Street address"
                :rules="[rules.required('Street')]"
                :error-messages="fieldErrors['address.line1']"
              />
            </v-col>
            <v-col cols="12" sm="4">
              <v-text-field v-model="model.address.line2" label="Apt / Unit" />
            </v-col>
            <v-col cols="12" sm="5">
              <v-text-field
                v-model="model.address.city"
                label="City"
                :rules="[rules.required('City')]"
                :error-messages="fieldErrors['address.city']"
              />
            </v-col>
            <v-col cols="6" sm="3">
              <v-text-field
                v-model="model.address.state"
                label="State"
                maxlength="2"
                :rules="[rules.required('State'), rules.state()]"
                :error-messages="fieldErrors['address.state']"
              />
            </v-col>
            <v-col cols="6" sm="4">
              <v-text-field
                v-model="model.address.postalCode"
                label="ZIP code"
                :rules="[rules.required('ZIP'), rules.zip()]"
                :error-messages="fieldErrors['address.postalCode']"
              />
            </v-col>
          </v-row>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="open = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" type="submit" :loading="saving">Save</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>
