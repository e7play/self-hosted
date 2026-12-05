cd /home/zhaishis/Projects/CODE/e7/stoat/crates/services/e7/src
python3 - <<'PYEOF'
p='mesh.rs'; s=open(p).read()
a='''    /// UI info; any server member may look.
    pub async fn info(&self, user: &User, channel_id: &str) -> Result<MeshInfo, String> {'''.replace('    ///', '    ///')
b='''    /// UI info for a channel that may not have mesh enabled yet (200 + disabled instead of 400).
    pub async fn info_or_disabled(&self, user: &User, channel_id: &str) -> Result<MeshInfo, String> {
        let (channel, server) = self.server_of(channel_id).await?;
        self.require_server_member(user, &server).await?;
        match self.store.get::<MeshChannel>(COL_MESH, channel_id).await? {
            Some(_) => self.info(user, channel_id).await,
            None => Ok(MeshInfo {
                channel_id: channel_id.to_string(),
                server_id: server,
                provider: ProviderType::Easytier,
                region: std::env::var("E7_DEFAULT_REGION").unwrap_or_else(|_| "cn".into()),
                status: "disabled".into(),
                node: NodeSummary {
                    name: String::new(),
                    kind: ProviderType::Easytier,
                    region: String::new(),
                    community: false,
                    health: "unknown".into(),
                },
                members: Vec::new(),
                my_ip: None,
            }),
        }
    }

    /// UI info; any server member may look.
    pub async fn info(&self, user: &User, channel_id: &str) -> Result<MeshInfo, String> {'''
assert a in s, 'anchor missing'
s=s.replace(a,b,1)
open(p,'w').write(s)
print('info_or_disabled added')
PYEOF