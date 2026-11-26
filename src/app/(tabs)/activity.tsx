import { useState } from "react";

import { Button, FlatList, Text, TextInput, View } from "react-native";

import { useTransactions } from "@/hooks/useTransactions";

import {
    ErrorState,
    LoadingState,
    styles,
    TransactionRow,
} from "@/components/functional-ui";

const PAGE_SIZE = 50;

export default function ActivityScreen() {
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [reviewOnly, setReviewOnly] = useState(false);

  const query = useTransactions({
    search: search.trim() || undefined,
    needsReview: reviewOnly ? true : undefined,
    limit,
  });

  const transactions = query.data ?? [];

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#FFFFFF",
      }}
    >
      <View
        style={{
          padding: 16,
          gap: 12,
        }}
      >
        <TextInput
          style={styles.input}
          placeholder="Search transactions"
          value={search}
          autoCorrect={false}
          onChangeText={(value) => {
            setSearch(value);
            setLimit(PAGE_SIZE);
          }}
        />

        <Button
          title={
            reviewOnly
              ? "Show all transactions"
              : "Show transactions needing review"
          }
          onPress={() => {
            setReviewOnly((previous) => !previous);
            setLimit(PAGE_SIZE);
          }}
        />

        <Text>{transactions.length} transactions shown</Text>
      </View>

      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : (
        <FlatList
          data={transactions}
          keyExtractor={(item) => item.transaction.id}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: 24,
          }}
          refreshing={query.isRefetching}
          onRefresh={() => {
            void query.refetch();
          }}
          renderItem={({ item }) => (
            <TransactionRow
              transaction={item.transaction}
              accountName={item.account.name}
              categoryName={item.category?.name}
            />
          )}
          ListEmptyComponent={<Text>No matching transactions.</Text>}
          ListFooterComponent={
            transactions.length === limit ? (
              <Button
                title="Load more"
                onPress={() => setLimit((previous) => previous + PAGE_SIZE)}
              />
            ) : undefined
          }
        />
      )}
    </View>
  );
}
