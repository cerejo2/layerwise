-- The trigger functions run as triggers only; nobody needs to call them through the API
-- (Supabase's security advisor flagged farm_job_limits as callable at /rest/v1/rpc).
-- farm_owns_shop and farm_shop_open stay callable by signed-in callers on purpose: the policies
-- run them as the caller, and they answer only yes or no about a shop. move_job and
-- withdraw_job are the app's own calls.
revoke execute on function public.farm_job_limits() from public, anon, authenticated;
revoke execute on function public.farm_touch() from public, anon, authenticated;
