<template>
  <v-main>
    <v-container class="fill-height justify-center">
      <v-empty-state
        icon="mdi-map-marker-question-outline"
        title="Page not found"
        text="The page you requested does not exist."
      >
        <template #actions>
          <v-btn color="primary" to="/">Go to dashboard</v-btn>
        </template>
      </v-empty-state>
    </v-container>
  </v-main>
</template>
