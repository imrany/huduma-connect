import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api, type AdminAttentionSummary} from './api.ts';

export function useAdminAttention() {
  const {user, isAuthLoading, isOnline} = useHuduma();
  const queryClient = useQueryClient();

  const isAdminOrManager = Boolean(
    user && (user.role === 'admin' || user.role === 'manager'),
  );

  const query = useQuery<AdminAttentionSummary>({
    queryKey: ['admin-attention', user?.id ?? 0],
    queryFn: () => api.getAdminAttention(),
    enabled: !isAuthLoading && isAdminOrManager && isOnline,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  });

  const ackMutation = useMutation({
    mutationFn: () => api.ackAdminAttention(),
    onSuccess: () => {
      void queryClient.invalidateQueries({queryKey: ['admin-attention']});
    },
  });

  const attention = isAdminOrManager ? (query.data ?? null) : null;
  const attentionCount = attention?.attentionCount ?? 0;
  const pendingCount = attention?.pendingCount ?? 0;
  const unseenCount = attention?.unseenCount ?? 0;

  return {
    isAdminOrManager,
    attention,
    attentionCount,
    pendingCount,
    unseenCount,
    hasAttention: attentionCount > 0,
    isLoading: query.isLoading,
    refetch: query.refetch,
    acknowledge: () => ackMutation.mutateAsync(),
    isAcknowledging: ackMutation.isPending,
  };
}
