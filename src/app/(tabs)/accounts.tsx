import { Pressable, Text, View } from "react-native";

import { useBalances } from "@/hooks/useBalances";

import {
  ErrorState,
  InfoRow,
  LoadingState,
  money,
  Page,
  Section,
} from "@/components/functional-ui";
import { useRouter } from "expo-router";

export default function AccountsScreen() {
  const query = useBalances();
  const router = useRouter();

  if (query.isPending) {
    return <LoadingState />;
  }

  if (query.isError || !query.data) {
    return (
      <Page>
        <ErrorState
          onRetry={() => {
            void query.refetch();
          }}
        />
      </Page>
    );
  }

  const summary = query.data;

  return (
    <Page>
      <Section title="Overview">
        <InfoRow label="Assets" value={money(summary.totalAssets)} />

        <InfoRow label="Liabilities" value={money(summary.totalLiabilities)} />

        <InfoRow label="Net worth" value={money(summary.netWorth)} />
      </Section>

      {summary.accounts.length === 0 && (
        <Text>No accounts registered yet.</Text>
      )}

      {summary.accounts.map((item) => (
        <Pressable
          accessibilityRole="button"
          key={item.account.id}
          onPress={() =>
            router.push({
              pathname: "/account/[id]",
              params: {
                id: item.account.id,
              },
            })
          }
        >
          <Section key={item.account.id} title={item.account.name}>
            <Text>{item.account.type.replace(/_/g, " ")}</Text>

            <View style={{ gap: 4 }}>
              <Text>
                {item.isLiability ? "Outstanding liability" : "Current balance"}
              </Text>

              <Text
                style={{
                  fontSize: 24,
                  fontWeight: "700",
                  color: item.isLiability ? "#C2410C" : "#111827",
                }}
              >
                {money(
                  item.isLiability && item.effectiveBalance !== null
                    ? Math.abs(item.effectiveBalance)
                    : item.effectiveBalance,
                )}
              </Text>
            </View>

            <InfoRow label="Balance source" value={item.balanceSource} />

            {!item.isLiability && (
              <>
                <InfoRow
                  label="Reported balance"
                  value={money(item.reportedBalance)}
                />

                <InfoRow
                  label="Calculated balance"
                  value={money(item.calculatedBalance)}
                />
              </>
            )}

            {item.liability && (
              <InfoRow
                label="Available limit"
                value={money(item.liability.availableLimit)}
              />
            )}

            {item.isProvisional && (
              <Text style={{ color: "#B45309" }}>
                Balance requires reconciliation.
              </Text>
            )}

            {item.reportedBalanceAt && (
              <Text>
                Last reported: {item.reportedBalanceAt.toLocaleString()}
              </Text>
            )}
          </Section>
        </Pressable>
      ))}
    </Page>
  );
}
