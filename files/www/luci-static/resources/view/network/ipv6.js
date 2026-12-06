'use strict';
'require view';
'require fs';
'require ui';

const MODE_META = {
	'on': {
		label: '模式 1：全开 IPv6（WAN + LAN）',
		badgeBg: '#28a745',
		btnBase: '✔ 全开 IPv6（WAN+LAN）',
		runningText: '正在切换至【全开 IPv6（WAN+LAN）】...',
		doneText: '✔ 已切换至全开 IPv6（WAN+LAN）'
	},
	'wan-only': {
		label: '模式 2：仅外网 IPv6（LAN 纯 IPv4 · Honk 推荐）',
		badgeBg: '#0070f3',
		btnBase: '🛡 仅外网 IPv6（LAN 纯 IPv4 · 推荐）',
		runningText: '正在切换至【仅外网 IPv6（LAN 纯 IPv4）】...',
		doneText: '✔ 已切换至仅外网 IPv6（LAN 纯 IPv4）'
	},
	'off': {
		label: '模式 3：已彻底关闭公网 IPv6（WAN + LAN 全关）',
		badgeBg: '#dc3545',
		btnBase: '✖ 彻底关闭公网 IPv6（WAN+LAN）',
		runningText: '正在彻底关闭公网 IPv6（含 PPPoE noipv6）...',
		doneText: '✔ 已彻底关闭公网 IPv6'
	},
	'custom': {
		label: '混合 / 待重拨状态',
		badgeBg: '#d97706',
		btnBase: '',
		runningText: '正在刷新状态...',
		doneText: '✔ 状态已刷新'
	}
};

return view.extend({
	currentState: {
		mode: 'custom',
		label: '读取中...',
		ppp_noipv6: false
	},

	fetchState: function() {
		return Promise.all([
			fs.exec('/usr/bin/ipv6-switch', ['status']),
			fs.exec('/usr/bin/ipv6-switch', ['json'])
		]).then(function(results) {
			const statusRes = results[0];
			const jsonRes = results[1];
			const statusText = (statusRes && statusRes.stdout) ? statusRes.stdout : '无法读取状态';
			let state = { mode: 'custom', label: '未知状态', ppp_noipv6: false };
			if (jsonRes && jsonRes.stdout) {
				try {
					state = JSON.parse(jsonRes.stdout.trim());
				} catch (e) {
					// fallback to default state
				}
			}
			return { statusText: statusText, state: state };
		});
	},

	load: function() {
		const self = this;
		return this.fetchState().then(function(data) {
			self.currentState = data.state;
			return data;
		}).catch(function(err) {
			return {
				statusText: '获取状态失败: ' + err,
				state: { mode: 'custom', label: '获取失败', ppp_noipv6: false }
			};
		});
	},

	updateVisualState: function(state, statusText) {
		this.currentState = state;
		const badge = document.getElementById('ipv6-mode-badge');
		const statusBox = document.getElementById('ipv6-status-text');
		const meta = MODE_META[state.mode] || MODE_META['custom'];

		if (statusBox && statusText) {
			statusBox.textContent = statusText;
		}
		if (badge) {
			badge.textContent = '● 当前：' + (state.label || meta.label);
			badge.style.backgroundColor = meta.badgeBg;
		}

		const modeKeys = ['on', 'wan-only', 'off'];
		for (let i = 0; i < modeKeys.length; i++) {
			const key = modeKeys[i];
			const btn = document.getElementById('ipv6-btn-' + key);
			if (!btn) continue;
			const isActive = (state.mode === key);
			btn.textContent = MODE_META[key].btnBase + (isActive ? ' [当前]' : '');
			btn.style.boxShadow = isActive ? '0 0 0 3px rgba(255,255,255,0.65), 0 2px 8px rgba(0,0,0,0.35)' : 'none';
			btn.style.opacity = isActive ? '1' : '0.88';
		}
	},

	willRedialWan: function(action) {
		if (action === 'off') {
			return !this.currentState.ppp_noipv6 || this.currentState.mode !== 'off';
		}
		if (action === 'on' || action === 'wan-only') {
			return this.currentState.ppp_noipv6 === true;
		}
		return false;
	},

	requestSwitch: function(action) {
		const self = this;
		if (action === 'status' || !this.willRedialWan(action)) {
			return this.executeSwitch(action);
		}

		const targetLabel = (MODE_META[action] && MODE_META[action].label) ? MODE_META[action].label : action;
		const detailText = (action === 'off')
			? '切换至【' + targetLabel + '】会向 /etc/ppp/options 写入 noipv6 并重拨一次 WAN（外网将短暂断开约 3 秒），内网管理页与 Honk/Tailscale 虚拟网卡不受影响。'
			: '从彻底关闭模式切回【' + targetLabel + '】会移除 /etc/ppp/options 中的 noipv6 并重拨一次 WAN（外网将短暂断开约 3 秒）以恢复外网 IPv6 协商。';

		ui.showModal('确认切换并重拨 WAN', [
			E('p', { 'style': 'line-height: 1.6;' }, [detailText]),
			E('div', { 'class': 'right', 'style': 'margin-top: 16px; display: flex; gap: 10px; justify-content: flex-end;' }, [
				E('button', {
					'class': 'btn cbi-button cbi-button-neutral',
					'click': ui.hideModal
				}, ['取消']),
				E('button', {
					'class': 'btn cbi-button cbi-button-action',
					'style': (action === 'off')
						? 'background-color: #dc3545 !important; border-color: #dc3545 !important; color: #fff !important;'
						: 'background-color: #0070f3 !important; border-color: #0070f3 !important; color: #fff !important;',
					'click': function() {
						ui.hideModal();
						self.executeSwitch(action);
					}
				}, ['确认并切换'])
			])
		]);
	},

	executeSwitch: function(action) {
		const self = this;
		const out = document.getElementById('ipv6-log');
		const actionHint = document.getElementById('ipv6-action-hint');
		const buttons = document.querySelectorAll('.ipv6-btn');

		for (let i = 0; i < buttons.length; i++) {
			buttons[i].setAttribute('disabled', 'true');
		}

		const meta = MODE_META[action];
		const runningMsg = meta ? meta.runningText : '正在刷新状态...';

		if (actionHint) {
			actionHint.textContent = runningMsg;
			actionHint.style.color = '#0070f3';
		}
		if (out) {
			out.textContent = runningMsg + '\n请稍候...\n';
		}

		let execCode = 0;
		return fs.exec('/usr/bin/ipv6-switch', [action]).then(function(res) {
			execCode = (res && typeof res.code === 'number') ? res.code : 0;
			if (out) {
				out.textContent = (res && res.stdout ? res.stdout : '') + (res && res.stderr ? res.stderr : '');
			}
			return self.fetchState();
		}).then(function(data) {
			self.updateVisualState(data.state, data.statusText);
			if (actionHint) {
				if (execCode !== 0) {
					actionHint.textContent = '✖ 执行异常（退出码 ' + execCode + '），请查看下方日志';
					actionHint.style.color = '#dc3545';
				} else {
					actionHint.textContent = meta ? meta.doneText : '✔ 状态已刷新';
					actionHint.style.color = (action === 'off') ? '#dc3545' : ((action === 'wan-only') ? '#0070f3' : '#28a745');
				}
			}
		}).catch(function(err) {
			if (out) {
				out.textContent += '\n执行出错: ' + err;
			}
			if (actionHint) {
				actionHint.textContent = '✖ 执行失败: ' + err;
				actionHint.style.color = '#dc3545';
			}
		}).finally(function() {
			for (let i = 0; i < buttons.length; i++) {
				buttons[i].removeAttribute('disabled');
			}
		});
	},

	render: function(data) {
		const self = this;
		const state = (data && data.state) ? data.state : this.currentState;
		const statusText = (data && data.statusText) ? data.statusText : '正在读取...';
		const meta = MODE_META[state.mode] || MODE_META['custom'];

		const makeModeBtn = function(modeKey, bgColor) {
			const isActive = (state.mode === modeKey);
			return E('button', {
				'id': 'ipv6-btn-' + modeKey,
				'class': 'btn cbi-button ipv6-btn',
				'style': 'font-size: 14px; font-weight: bold; padding: 10px 20px; background-color: ' + bgColor + ' !important; border-color: ' + bgColor + ' !important; color: #fff !important;' +
					(isActive ? ' box-shadow: 0 0 0 3px rgba(255,255,255,0.65), 0 2px 8px rgba(0,0,0,0.35); opacity: 1;' : ' opacity: 0.88;'),
				'click': ui.createHandlerFn(self, function() {
					return self.requestSwitch(modeKey);
				})
			}, [MODE_META[modeKey].btnBase + (isActive ? ' [当前]' : '')]);
		};

		const statusCard = E('div', { 'class': 'cbi-section' }, [
			E('div', { 'style': 'display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; margin-bottom: 10px;' }, [
				E('h3', { 'style': 'margin: 0;' }, ['当前运行状态']),
				E('span', {
					'id': 'ipv6-mode-badge',
					'style': 'display: inline-block; padding: 5px 14px; border-radius: 999px; font-size: 13px; font-weight: bold; color: #fff; background-color: ' + meta.badgeBg + ';'
				}, ['● 当前：' + (state.label || meta.label)])
			]),
			E('pre', {
				'id': 'ipv6-status-text',
				'style': 'padding: 14px; background: rgba(0,0,0,0.18); border-radius: 6px; font-family: monospace; font-size: 13px; line-height: 1.6; white-space: pre-wrap;'
			}, [statusText])
		]);

		const actionSection = E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, ['三模式一键切换']),
			E('div', { 'style': 'display: flex; gap: 12px; margin: 16px 0; align-items: center; flex-wrap: wrap;' }, [
				makeModeBtn('on', '#28a745'),
				makeModeBtn('wan-only', '#0070f3'),
				makeModeBtn('off', '#dc3545'),
				E('button', {
					'class': 'btn cbi-button cbi-button-neutral ipv6-btn',
					'style': 'font-size: 14px; padding: 10px 18px;',
					'click': ui.createHandlerFn(this, function() {
						return self.requestSwitch('status');
					})
				}, ['🔄 刷新状态'])
			]),
			E('div', {
				'id': 'ipv6-action-hint',
				'style': 'font-size: 14px; font-weight: bold; min-height: 22px; margin-bottom: 8px;'
			}, ['']),
			E('div', { 'class': 'cbi-section-descr', 'style': 'margin-top: 8px; font-size: 13px; opacity: 0.85; line-height: 1.7;' }, [
				E('div', {}, ['• 【全开 IPv6】：开启 WAN6 与 LAN DHCPv6/RA，内网设备获取公网 IPv6，自动放行 dnsmasq 与 Honk 的 AAAA 解析。']),
				E('div', {}, ['• 【仅外网 IPv6（推荐）】：内网保持纯 IPv4 零泄露（关闭 RA/DHCPv6/SLAAC 并联动 Honk 拦截 AAAA），仅保留路由器外网口 IPv6，便于 Honk 连接 IPv6 节点；与全开互切零断网。']),
				E('div', {}, ['• 【彻底关闭公网 IPv6】：写入 PPPoE noipv6 并重拨 WAN（约 3 秒）彻底清除外网公网 IPv6；绝不禁用内核全局 IPv6，完整保护 Honk (dae0) 与 Tailscale。'])
			])
		]);

		const logSection = E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, ['操作执行日志']),
			E('textarea', {
				'id': 'ipv6-log',
				'style': 'width: 100%; height: 190px; font-family: monospace; font-size: 13px; background: rgba(0,0,0,0.22); border-radius: 6px; padding: 12px; border: 1px solid rgba(255,255,255,0.1);',
				'readonly': true,
				'wrap': 'off'
			}, ['就绪。点击上方模式按钮即可切换并在此查看实时日志。'])
		]);

		return E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, ['IPv6 三模式开关']),
			E('div', { 'class': 'cbi-map-descr' }, [
				'专为 OpenWrt + Honk 定制的 IPv6 控制面板，自动联动 dnsmasq 与 Honk 透明 DNS，安全保护内部虚拟网卡。'
			]),
			statusCard,
			actionSection,
			logSection
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
